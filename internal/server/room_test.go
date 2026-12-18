package server

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"path/filepath"
	"reflect"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"testing/fstest"
	"time"

	"github.com/gorilla/websocket"
	"github.com/maintainer64/azul/internal/bot"
	"github.com/maintainer64/azul/internal/game"
	"github.com/maintainer64/azul/internal/play"
	"github.com/maintainer64/azul/internal/storage"
)

func openService(t *testing.T, path string) (*Service, *storage.Store) {
	t.Helper()
	store, err := storage.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.Close() })
	service, err := New(store)
	if err != nil {
		t.Fatal(err)
	}
	return service, store
}

func setup(t *testing.T, mode string, levels ...bot.Level) (*Service, *room, time.Time) {
	t.Helper()
	service, _ := openService(t, filepath.Join(t.TempDir(), "test.sqlite"))
	now := time.Date(2026, 1, 1, 1, 1, 0, 0, time.UTC)
	service.now = func() time.Time { return now }
	r, err := service.create("Table", "Host", "host", true, Settings{Mode: "online", Game: "azul", Rules: game.Classic, Seats: levels, Timer: mode, Seconds: 30})
	if err != nil {
		t.Fatal(err)
	}
	for i, level := range levels {
		if level == bot.Human && i != 0 {
			if err := service.join(r, "guest", "Guest", r.data.Invite); err != nil {
				t.Fatal(err)
			}
		}
	}
	runCommand(t, service, r, "host", "start", nil)
	return service, r, now
}

func runCommand(t *testing.T, s *Service, r *room, session, kind string, edit func(*Command)) {
	t.Helper()
	cmd := Command{ID: randomID(), Revision: r.revision, Kind: kind}
	if edit != nil {
		edit(&cmd)
	}
	if err := s.command(r, session, cmd); err != nil {
		t.Fatal(err)
	}
}

func TestUndoAndReplayAcrossAutomaticMoves(t *testing.T) {
	s, r, now := setup(t, "soft", bot.Human, bot.Normal, bot.Human)
	// Pin the next seat so that an automatic action follows the host.
	r.data.Game.Azul.Current = 0
	before := r.data.Game
	runCommand(t, s, r, "host", "move", func(cmd *Command) { cmd.Move = new(int) })
	if r.data.Game.Current() != 1 {
		t.Fatal("expected a bot after host")
	}
	r.data.Updated = now.Add(-time.Second)
	s.advance(context.Background(), r)
	awaitRevision(t, r, 5)
	after, _, _ := r.snapshot("guest", "", now)
	runCommand(t, s, r, "host", "undo", func(cmd *Command) { cmd.Accept = true })
	runCommand(t, s, r, "guest", "undo", func(cmd *Command) { cmd.Accept = false })
	if r.data.UndoVote != nil || !reflect.DeepEqual(after.Game.Azul.Boards, r.data.Game.Observe(2).Azul.Boards) {
		t.Fatal("declined vote changed the position")
	}
	runCommand(t, s, r, "host", "undo", func(cmd *Command) { cmd.Accept = true })
	runCommand(t, s, r, "guest", "undo", func(cmd *Command) { cmd.Accept = true })
	if !reflect.DeepEqual(before, r.data.Game) || !r.data.Deadline.Equal(now.Add(30*time.Second)) || r.data.Undo != nil {
		t.Fatal("undo did not restore board, bag, random state and full clock")
	}
	id := r.data.GameID
	position := *r.data.Game
	clone := *position.Azul
	position.Azul = &clone
	position.Azul.Phase, position.Azul.Winners = game.Finished, []int{0}
	r.data.Game = &position
	r.data.History = []Result{{ID: id, Winners: []int{0}, Scores: []int{42, 9, 13}}}
	runCommand(t, s, r, "host", "rematch", func(cmd *Command) { cmd.Accept = true })
	if r.data.GameID != id {
		t.Fatal("started without guest")
	}
	runCommand(t, s, r, "guest", "rematch", func(cmd *Command) { cmd.Accept = true })
	if r.data.GameID == id || r.data.Game.Azul.Round != 1 || len(r.data.History) != 1 {
		t.Fatal("rematch lost history or reused the prior game")
	}
}

func awaitRevision(t *testing.T, r *room, want uint64) {
	t.Helper()
	until := time.Now().Add(5 * time.Second)
	for time.Now().Before(until) {
		r.mu.Lock()
		got, changed := r.revision, r.changed
		r.mu.Unlock()
		if got >= want {
			return
		}
		select {
		case <-changed:
		case <-time.After(time.Until(until)):
		}
	}
	t.Fatalf("room did not reach revision %d", want)
}

func TestTimersAtExactDeadline(t *testing.T) {
	for _, mode := range []string{"soft", "hard"} {
		t.Run(mode, func(t *testing.T) {
			s, r, now := setup(t, mode, bot.Human, bot.Human)
			s.now = func() time.Time { return now.Add(30 * time.Second) }
			turn := r.data.Game.Current()
			session := r.data.Sessions[turn]
			cmd := Command{ID: randomID(), Revision: r.revision, Kind: "move", Move: new(int)}
			if mode == "soft" {
				s.advance(context.Background(), r)
				if err := s.command(r, session, cmd); err != nil {
					t.Fatal(err)
				}
				return
			}
			s.advance(context.Background(), r)
			err := s.command(r, session, cmd)
			if !errors.Is(err, errTooLate) && !errors.Is(err, errStale) {
				t.Fatalf("late move returned %v", err)
			}
			awaitRevision(t, r, cmd.Revision+1)
			view, _, _ := r.snapshot(session, "", now)
			if view.Game.Current == turn || view.Revision != cmd.Revision+1 {
				t.Fatal("expected exactly one automatic action")
			}
		})
	}
}

type failStore struct{ repository }

func (f failStore) Save(storage.Room, storage.Event) error { return io.ErrClosedPipe }

func TestFailedWriteAndReconnect(t *testing.T) {
	path := filepath.Join(t.TempDir(), "resume.sqlite")
	s, store := openService(t, path)
	r, err := s.create("Table", "Host", "host", false, Settings{Mode: "online", Game: "azul", Rules: game.Gray, Timer: "hard", Seconds: 30, Seats: []bot.Level{bot.Human, bot.Human}})
	if err != nil {
		t.Fatal(err)
	}
	if err := s.join(r, "guest", "Guest", ""); err != nil {
		t.Fatal(err)
	}
	runCommand(t, s, r, "host", "start", nil)
	view, _, _ := r.snapshot("host", "", s.now())
	cmd := Command{ID: randomID(), Kind: "move", Revision: view.Revision, Move: new(int)}
	actor := r.data.Sessions[r.data.Game.Current()]
	s.store = failStore{s.store}
	if err := s.command(r, actor, cmd); !errors.Is(err, errStorage) {
		t.Fatalf("save failure: %v", err)
	}
	failed, _, _ := r.snapshot("host", "", view.ServerTime)
	if failed.Revision != view.Revision || failed.Last != nil || !reflect.DeepEqual(failed.Game, view.Game) {
		t.Fatal("failed write was published")
	}
	s.store = store
	if err := s.command(r, actor, cmd); err != nil {
		t.Fatal(err)
	}
	accepted, _, _ := r.snapshot("host", "", view.ServerTime)
	if err := store.Close(); err != nil {
		t.Fatal(err)
	}
	resumed, _ := openService(t, path)
	restored := resumed.room(r.id)
	got, _, _ := restored.snapshot("host", "", view.ServerTime)
	if got.Revision != view.Revision+1 || !got.Deadline.Equal(accepted.Deadline) || !reflect.DeepEqual(got.Game, accepted.Game) || got.Last == nil {
		t.Fatal("restarted service failed to restore accepted changes")
	}
	if err := resumed.command(restored, actor, cmd); err != nil || restored.revision != got.Revision {
		t.Fatal("retry after restart was not idempotent")
	}
}

func TestWebSocketSnapshotsAndSpectators(t *testing.T) {
	s, r, _ := setup(t, "off", bot.Human, bot.Human)
	server := httptest.NewServer(s.Handler(fstest.MapFS{"index.html": {Data: []byte("client")}}, false))
	defer server.Close()
	jar, _ := cookiejar.New(nil)
	httpClient := &http.Client{Jar: jar}
	response, err := httpClient.Post(server.URL+"/api/session", "application/json", strings.NewReader("{}"))
	if err != nil {
		t.Fatal(err)
	}
	_ = response.Body.Close()
	cookies := response.Cookies()
	if len(cookies) != 1 || !cookies[0].HttpOnly || cookies[0].SameSite != http.SameSiteLaxMode {
		t.Fatalf("invalid session cookie: %v", cookies)
	}
	wsURL := "ws" + strings.TrimPrefix(server.URL, "http") + "/api/rooms/" + r.id + "/ws?watch=" + r.data.Watch
	conn, _, err := websocket.DefaultDialer.Dial(wsURL, http.Header{"Origin": {server.URL}})
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	_ = conn.SetReadDeadline(time.Now().Add(5 * time.Second))
	var payload json.RawMessage
	if err := conn.ReadJSON(&payload); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(strings.ToLower(string(payload)), "\"bag\"") || strings.Contains(string(payload), r.data.Invite) {
		t.Fatal("snapshot exposed private state")
	}
	var view socketEvent
	_ = json.Unmarshal(payload, &view)
	if view.Snapshot == nil || view.Snapshot.Seat != -1 || len(view.Snapshot.Game.Legal) > 0 {
		t.Fatal("spectator has player view")
	}
	actor := r.data.Sessions[r.data.Game.Current()]
	runCommand(t, s, r, actor, "move", func(cmd *Command) { cmd.Move = new(int) })
	if err := conn.ReadJSON(&view); err != nil || view.Snapshot == nil || view.Snapshot.Last == nil {
		t.Fatalf("missing broadcast: %+v %v", view, err)
	}
}

type gatedStore struct {
	repository
	updates atomic.Int32
}

func (s *gatedStore) Save(room storage.Room, event storage.Event) error {
	if event.Kind == "bot" {
		s.updates.Add(1)
	}
	return s.repository.Save(room, event)
}

func TestStaleBotCannotApplyAfterUndo(t *testing.T) {
	s, r, _ := setup(t, "off", bot.Human, bot.Hard)
	r.data.Game.Azul.Current = 0
	runCommand(t, s, r, "host", "move", func(cmd *Command) { cmd.Move = new(int) })
	s.store = &gatedStore{repository: s.store}
	// Hold the room mutex until the vote is committed so the search result is stale.
	r.mu.Lock()
	revision, state := r.revision, *r.data.Game
	r.searching = true
	var wg sync.WaitGroup
	wg.Go(func() {
		action := state.Choose(context.Background(), bot.Normal, 19)
		s.applyAutomatic(context.Background(), r, revision, "bot", action)
	})
	next := r.data
	if err := next.apply(0, Command{Kind: "undo", Accept: true}, s.now()); err != nil {
		r.mu.Unlock()
		t.Fatal(err)
	}
	if err := s.commit(r, next, "undo", "", nil); err != nil {
		r.mu.Unlock()
		t.Fatal(err)
	}
	r.mu.Unlock()
	wg.Wait()
	if r.searching || r.revision != revision+1 || s.store.(*gatedStore).updates.Load() != 0 {
		t.Fatal("stale result modified restored state")
	}
}

func TestVotePausesClockAndBlocksMoves(t *testing.T) {
	s, r, start := setup(t, "hard", bot.Human, bot.Human)
	runCommand(t, s, r, r.data.Sessions[r.data.Game.Current()], "move", func(c *Command) { c.Move = new(int) })
	now := start.Add(10 * time.Second)
	s.now = func() time.Time { return now }
	runCommand(t, s, r, "host", "undo", func(c *Command) { c.Accept = true })
	if !r.data.Deadline.IsZero() {
		t.Fatal("clock kept running")
	}
	if err := s.command(r, r.data.Sessions[r.data.Game.Current()], Command{ID: randomID(), Revision: r.revision, Kind: "move", Move: new(int)}); !errors.Is(err, errInvalid) {
		t.Fatal("accepted move during vote")
	}
	now = now.Add(time.Minute)
	s.advance(context.Background(), r)
	if r.data.UndoVote != nil || r.data.Deadline.Sub(now) != 20*time.Second {
		t.Fatal("vote did not restore remaining time")
	}
}

func TestStudioJournalAfterRestart(t *testing.T) {
	path := filepath.Join(t.TempDir(), "journal.sqlite")
	s, store := openService(t, path)
	host := randomID()
	cfg := Settings{Mode: "local", Game: "duel", Seats: []bot.Level{bot.Human, bot.Human}, Timer: "off"}
	r, err := s.create("shared device", "Owner", host, false, cfg)
	if err != nil {
		t.Fatal(err)
	}
	for i := range 16 {
		cmd := Command{ID: randomID(), Revision: r.revision, Kind: "move"}
		if err := s.command(r, host, cmd); !errors.Is(err, errInvalid) {
			t.Fatal("missing index accepted")
		}
		cmd.Move = new(int)
		if err := s.command(r, host, cmd); err != nil {
			t.Fatalf("move %d: %s", i, err)
		}
	}
	if !r.data.Game.Finished() {
		t.Fatal("still playing")
	}
	result := r.data.History[0]
	runCommand(t, s, r, host, "rematch", func(c *Command) { c.Accept = true })
	if err := store.Close(); err != nil {
		t.Fatal(err)
	}
	restored, _ := openService(t, path)
	for _, token := range []string{host, randomID()} {
		req := httptest.NewRequest("GET", "/api/journal", nil)
		req.AddCookie(&http.Cookie{Name: sessionCookie, Value: token})
		res := httptest.NewRecorder()
		restored.journalHTTP(res, req)
		var entries []journalEntry
		if err := json.NewDecoder(res.Body).Decode(&entries); err != nil {
			t.Fatal(err)
		}
		if token == host {
			if len(entries) != 1 || entries[0].ID != result.ID || !reflect.DeepEqual(entries[0].Scores, result.Scores) {
				t.Fatal("lost result")
			}
		} else if len(entries) != 0 {
			t.Fatal("another browser saw a private result")
		}
	}
}

func TestPracticeWithoutRooms(t *testing.T) {
	s, _ := openService(t, filepath.Join(t.TempDir(), "preview.sqlite"))
	handler := s.Handler(fstest.MapFS{}, false)
	for _, spec := range play.Catalog {
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, httptest.NewRequest("GET", "/api/games/"+string(spec.ID)+"/preview?rules=gray", nil))
		var v play.View
		if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &v) != nil || len(v.Legal) == 0 || v.Legal[0].Cell < 0 {
			t.Fatal("missing practice moves", spec.ID)
		}
		if spec.ID == play.Azul && (v.Azul == nil || v.Azul.Rules != game.Gray) {
			t.Fatal("wrong wall")
		}
	}
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest("GET", "/api/games/unknown/preview", nil))
	if rec.Code != http.StatusNotFound || len(s.roomsList()) > 0 {
		t.Fatal("invalid game or saved a preview")
	}
}

func TestCatalogSettingsAndLocalBots(t *testing.T) {
	cfg := Settings{Mode: "solo", Game: "duel", Timer: "off", Seats: []bot.Level{bot.Human, bot.Normal}}
	if !cfg.valid() {
		t.Fatal("valid solo room rejected")
	}
	cfg.Seats = append(cfg.Seats, bot.Easy)
	if cfg.valid() {
		t.Fatal("duel accepted extra seat")
	}
	cfg.Game = "cats"
	cfg.Seats[2] = bot.Human
	if cfg.valid() {
		t.Fatal("solo room accepted guest")
	}
	cfg.Mode = "local"
	s, _ := openService(t, filepath.Join(t.TempDir(), "bots.sqlite"))
	r, err := s.create("Local", "Host", "host", false, cfg)
	if err != nil {
		t.Fatal(err)
	}
	runCommand(t, s, r, "host", "move", func(c *Command) { c.Move = new(int) })
	v, _, _ := r.snapshot("host", "", s.now())
	if v.Players[1].Level != bot.Normal || len(v.Game.Legal) > 0 {
		t.Fatal("bot seat exposed to local player")
	}
	if err := s.command(r, "host", Command{ID: randomID(), Revision: v.Revision, Kind: "move", Move: new(int)}); !errors.Is(err, errInvalid) {
		t.Fatal("bot impersonation accepted")
	}
}

func TestDirectoryOrdersTurnsAndJoinableRooms(t *testing.T) {
	s, _ := openService(t, filepath.Join(t.TempDir(), "rooms.sqlite"))
	user, other := randomID(), randomID()
	add := func(owner, mode string, private bool) *room {
		t.Helper()
		r, err := s.create("Table", "Host", owner, private, Settings{Game: "duel", Mode: mode, Timer: "off", Seats: []bot.Level{bot.Human, bot.Human}})
		if err != nil {
			t.Fatal(err)
		}
		return r
	}
	mine := add(user, "local", true)
	waiting := add(user, "online", true)
	free := add(other, "online", false)
	active := add(other, "online", false)
	if err := s.join(active, randomID(), "Second", ""); err != nil {
		t.Fatal(err)
	}
	runCommand(t, s, active, other, "start", nil)
	add(other, "online", true)
	req := httptest.NewRequest(http.MethodGet, "/api/rooms", nil)
	req.AddCookie(&http.Cookie{Name: sessionCookie, Value: user})
	res := httptest.NewRecorder()
	s.listHTTP(res, req)
	var got []roomListing
	if err := json.NewDecoder(res.Body).Decode(&got); err != nil {
		t.Fatal(err)
	}
	if len(got) != 4 || got[0].ID != mine.id || got[1].ID != waiting.id || got[2].ID != free.id || got[3].ID != active.id {
		t.Fatalf("unexpected room order or private room exposed: %+v", got)
	}
	if !got[0].YourTurn || got[0].Round != 1 || len(got[0].Seats) != 2 || !got[1].Private || got[2].Free != 1 || got[3].YourTurn {
		t.Fatalf("wrong actions for this session: %+v", got)
	}
}
