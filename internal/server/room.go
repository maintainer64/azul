package server

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log/slog"
	"slices"
	"strconv"
	"sync"
	"time"

	"github.com/maintainer64/azul/internal/bot"
	"github.com/maintainer64/azul/internal/game"
	"github.com/maintainer64/azul/internal/storage"
)

type Settings struct {
	Mode    string       `json:"mode,omitempty"`
	Rules   game.Ruleset `json:"rules"`
	Timer   string       `json:"timer"`
	Seconds int          `json:"seconds"`
	Seats   []bot.Level  `json:"seats"`
}

func (s Settings) valid() bool {
	if s.Rules != game.Classic && s.Rules != game.Gray {
		return false
	}
	if s.Timer != "off" && s.Timer != "soft" && s.Timer != "hard" {
		return false
	}
	if s.Timer != "off" && !slices.Contains([]int{30, 60, 120, 300}, s.Seconds) {
		return false
	}
	if len(s.Seats) < 2 || len(s.Seats) > 4 || s.Seats[0] != bot.Human {
		return false
	}
	if s.Mode != "" && s.Mode != "solo" && s.Mode != "local" && s.Mode != "tutorial" {
		return false
	}
	for i, level := range s.Seats {
		if !level.Valid() || (s.Mode == "local" && level != bot.Human) ||
			((s.Mode == "solo" || s.Mode == "tutorial") && i > 0 && level == bot.Human) {
			return false
		}
	}
	return true
}

type Player struct {
	Name  string    `json:"name"`
	Level bot.Level `json:"level"`
}

type MoveVisual struct {
	Revision  uint64        `json:"revision"`
	Seat      int           `json:"seat"`
	Action    game.Action   `json:"action"`
	Taken     int           `json:"taken"`
	Leftovers [5]uint8      `json:"leftovers"`
	Effects   []game.Effect `json:"effects"`
}
type Result struct {
	ID        string                `json:"id"`
	Winners   []int                 `json:"winners"`
	Scores    []int                 `json:"scores"`
	Breakdown []game.ScoreBreakdown `json:"breakdown,omitempty"`
}

type Vote struct {
	Until time.Time `json:"until"`
	Yes   [4]bool   `json:"yes"`
}

type roomState struct {
	Name          string
	Private       bool
	Invite        string
	Watch         string
	Settings      Settings
	Players       [4]Player
	Sessions      [4]string
	Game          *game.State
	GameID        string
	Undo          *game.State
	UndoVote      *Vote
	Rematch       [4]bool
	Deadline      time.Time
	History       []Result
	Visuals       []MoveVisual
	Penalties     [4]int
	UndoPenalties [4]int
	UndoVisuals   []MoveVisual
}

type room struct {
	mu        sync.Mutex
	id        string
	revision  uint64
	data      roomState
	changed   chan struct{}
	searching bool
}

type Snapshot struct {
	ID            string            `json:"id"`
	Name          string            `json:"name"`
	Private       bool              `json:"private"`
	Invite        string            `json:"invite,omitempty"`
	Watch         string            `json:"watch,omitempty"`
	Revision      uint64            `json:"revision"`
	Settings      Settings          `json:"settings"`
	Players       []Player          `json:"players"`
	Seat          int               `json:"seat"`
	Game          *game.Observation `json:"game"`
	GameID        string            `json:"gameId"`
	UndoAvailable bool              `json:"undoAvailable"`
	UndoVote      *Vote             `json:"undoVote"`
	Rematch       [4]bool           `json:"rematch"`
	Deadline      time.Time         `json:"deadline"`
	ServerTime    time.Time         `json:"serverTime"`
	History       []Result          `json:"history"`
	Visuals       []MoveVisual      `json:"visuals,omitempty"`
}

type Command struct {
	ID       string      `json:"id"`
	Revision uint64      `json:"revision"`
	Kind     string      `json:"kind"`
	Action   game.Action `json:"action"`
	Settings Settings    `json:"settings"`
	Accept   bool        `json:"accept"`
}

type repository interface {
	Load() ([]storage.Room, error)
	Create(storage.Room) error
	HasCommand(string, string) (bool, error)
	Save(storage.Room, storage.Event) error
}

type Service struct {
	mu      sync.RWMutex
	rooms   map[string]*room
	store   repository
	now     func() time.Time
	workers chan struct{}
	jobs    sync.WaitGroup
}

var (
	errForbidden = errors.New("forbidden")
	errInvalid   = errors.New("invalid_command")
	errStale     = errors.New("stale_revision")
	errStorage   = errors.New("storage_unavailable")
	errTooLate   = errors.New("turn_expired")
)

func New(store repository) (*Service, error) {
	service := &Service{rooms: make(map[string]*room), store: store, now: time.Now, workers: make(chan struct{}, 4)}
	records, err := store.Load()
	if err != nil {
		return nil, err
	}
	for _, record := range records {
		r := &room{id: record.ID, revision: record.Revision, changed: make(chan struct{})}
		if err := json.Unmarshal(record.Data, &r.data); err != nil {
			return nil, err
		}
		service.rooms[r.id] = r
	}
	return service, nil
}

func randomID() string {
	var bytes [16]byte
	rand.Read(bytes[:])
	return hex.EncodeToString(bytes[:])
}

func (s *Service) room(id string) *room {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.rooms[id]
}

func (s *Service) roomsList() []*room {
	s.mu.RLock()
	defer s.mu.RUnlock()
	rooms := make([]*room, 0, len(s.rooms))
	for _, r := range s.rooms {
		rooms = append(rooms, r)
	}
	return rooms
}

func (s *Service) create(name, nickname, session string, private bool, settings Settings) (*room, error) {
	if !settings.valid() {
		return nil, errInvalid
	}
	r := &room{id: randomID(), revision: 1, changed: make(chan struct{}), data: roomState{
		Name: name, Private: private || settings.Mode != "", Invite: randomID(), Watch: randomID(), Settings: settings,
	}}
	r.data.setSettings(settings)
	r.data.Sessions[0] = session
	r.data.Players[0].Name = nickname
	if settings.Mode == "local" {
		for i := 1; i < len(settings.Seats); i++ {
			r.data.Players[i].Name = "Player " + strconv.Itoa(i+1)
		}
	}
	if settings.Mode != "" {
		r.data.start(s.now())
	}
	data, err := json.Marshal(r.data)
	if err != nil {
		return nil, err
	}
	if err := s.store.Create(storage.Room{ID: r.id, Revision: r.revision, Data: data}); err != nil {
		slog.Error("create room", "error", err)
		return nil, errStorage
	}
	s.mu.Lock()
	s.rooms[r.id] = r
	s.mu.Unlock()
	return r, nil
}

func (d *roomState) setSettings(settings Settings) {
	d.Settings = settings
	for i := range d.Players {
		if i >= len(settings.Seats) {
			d.Players[i] = Player{}
			continue
		}
		level := settings.Seats[i]
		if level != bot.Human {
			d.Players[i] = Player{Name: "Bot " + strconv.Itoa(i+1), Level: level}
		} else if d.Sessions[i] == "" {
			d.Players[i] = Player{Level: bot.Human}
		}
	}
}

func (d *roomState) seat(session string) int {
	if session == "" {
		return -1
	}
	return slices.Index(d.Sessions[:], session)
}

func (r *room) snapshot(session, watch string, now time.Time) (Snapshot, <-chan struct{}, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	d := &r.data
	seat := d.seat(session)
	if (watch != "" && watch != d.Watch) || (seat < 0 && watch == "" && d.Private) {
		return Snapshot{}, nil, errForbidden
	}
	if watch != "" {
		seat = -1
	}
	view := Snapshot{ID: r.id, Name: d.Name, Private: d.Private, Revision: r.revision, Settings: d.Settings,
		Players: append([]Player{}, d.Players[:len(d.Settings.Seats)]...), Seat: seat, GameID: d.GameID,
		UndoAvailable: d.Undo != nil && seat >= 0, UndoVote: d.UndoVote, Rematch: d.Rematch, Deadline: d.Deadline,
		ServerTime: now, History: d.History, Visuals: d.Visuals}
	if seat >= 0 {
		view.Invite, view.Watch = d.Invite, d.Watch
	}
	if d.Game != nil {
		observer := seat
		if d.Settings.Mode == "local" && seat == 0 {
			observer = d.Game.Current
		}
		pos := d.Game.Observe(observer)
		view.Game = &pos
	}
	return view, r.changed, nil
}

func (s *Service) join(r *room, session, nick, invite string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	d := r.data
	if d.seat(session) >= 0 {
		return nil
	}
	if d.Game != nil || (d.Private && invite != d.Invite) {
		return errForbidden
	}
	for i, level := range d.Settings.Seats {
		if level == bot.Human && d.Sessions[i] == "" {
			d.Sessions[i], d.Players[i].Name = session, nick
			return s.commit(r, d, "join", "", nil)
		}
	}
	return errInvalid
}

func (s *Service) commit(r *room, next roomState, kind, key string, detail any) error {
	eventData, err := json.Marshal(detail)
	if err != nil {
		return err
	}
	revision := r.revision + 1
	if len(next.Visuals) > 0 && next.Visuals[len(next.Visuals)-1].Revision == 0 {
		next.Visuals[len(next.Visuals)-1].Revision = revision
	}
	data, err := json.Marshal(next)
	if err != nil {
		return err
	}
	event := storage.Event{RoomID: r.id, Revision: revision, Kind: kind, Data: eventData}
	if key != "" {
		event.CommandKey = &key
	}
	err = s.store.Save(storage.Room{ID: r.id, Revision: revision, Data: data}, event)
	if err != nil {
		slog.Error("save room", "room", r.id, "error", err)
		return errStorage
	}
	r.data, r.revision = next, revision
	close(r.changed)
	r.changed = make(chan struct{})
	return nil
}

func (s *Service) command(r *room, session string, cmd Command) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	d, now := r.data, s.now()
	seat := d.seat(session)
	if seat < 0 {
		return errForbidden
	}
	if !validID(cmd.ID) {
		return errInvalid
	}
	key := session + ":" + cmd.ID
	seen, err := s.store.HasCommand(r.id, key)
	if err != nil {
		return errStorage
	}
	if seen {
		return nil
	}
	if cmd.Revision != r.revision {
		return errStale
	}
	if err := d.apply(seat, cmd, now); err != nil {
		return err
	}
	detail := struct {
		Seat    int     `json:"seat"`
		Command Command `json:"command"`
	}{seat, cmd}
	return s.commit(r, d, cmd.Kind, key, detail)
}

func (d *roomState) apply(seat int, cmd Command, now time.Time) error {
	active := d.Game != nil && d.Game.Phase != game.Finished
	switch cmd.Kind {
	case "settings":
		if seat != 0 || d.Game != nil || cmd.Settings.Mode != d.Settings.Mode || !cmd.Settings.valid() {
			return errInvalid
		}
		for i, session := range d.Sessions {
			if session != "" && (i >= len(cmd.Settings.Seats) || cmd.Settings.Seats[i] != bot.Human) {
				return errInvalid
			}
		}
		d.setSettings(cmd.Settings)
	case "start":
		if seat != 0 || d.Game != nil {
			return errInvalid
		}
		for i, level := range d.Settings.Seats {
			if level == bot.Human && d.Sessions[i] == "" {
				return errInvalid
			}
		}
		d.start(now)
	case "move":
		if !active || (d.Game.Current != seat && !(seat == 0 && d.Settings.Mode == "local")) {
			return errInvalid
		}
		if d.Settings.Timer == "hard" && !d.Deadline.IsZero() && !now.Before(d.Deadline) {
			return errTooLate
		}
		before := *d.Game
		penalties, visuals := d.Penalties, d.Visuals
		if err := d.move(cmd.Action, now); err != nil {
			return err
		}
		if d.Game.Phase != game.Finished {
			d.Undo = &before
			d.UndoPenalties, d.UndoVisuals = penalties, visuals
		}
		d.UndoVote = nil
	case "undo":
		if !active || d.Undo == nil {
			return errInvalid
		}
		if d.UndoVote == nil || !now.Before(d.UndoVote.Until) {
			if !cmd.Accept {
				return errInvalid
			}
			d.UndoVote = &Vote{Until: now.Add(time.Minute)}
		} else {
			if !cmd.Accept {
				d.UndoVote = nil
				return nil
			}
			vote := *d.UndoVote
			d.UndoVote = &vote
		}
		d.UndoVote.Yes[seat] = true
		if d.unanimous(d.UndoVote.Yes) {
			d.Game, d.Undo, d.UndoVote = d.Undo, nil, nil
			d.Penalties = d.UndoPenalties
			d.Visuals = d.UndoVisuals
			d.UndoVisuals = nil
			d.setDeadline(now)
		}
	case "rematch":
		if d.Game == nil || d.Game.Phase != game.Finished {
			return errInvalid
		}
		d.Rematch[seat] = cmd.Accept
		if d.unanimous(d.Rematch) {
			d.start(now)
		}
	default:
		return errInvalid
	}
	return nil
}

func (d *roomState) unanimous(votes [4]bool) bool {
	if d.Settings.Mode == "local" {
		return votes[0]
	}
	for i, level := range d.Settings.Seats {
		if level == bot.Human && !votes[i] {
			return false
		}
	}
	return true
}

func (d *roomState) start(now time.Time) {
	d.GameID = randomID()
	state, _ := game.New(len(d.Settings.Seats), d.Settings.Rules, randSeed())
	if d.Settings.Mode == "tutorial" {
		for seed := uint64(1); ; seed++ {
			state, _ = game.New(len(d.Settings.Seats), d.Settings.Rules, seed)
			if state.Current == 0 {
				break
			}
		}
	}
	d.Game = &state
	d.Visuals, d.UndoVisuals, d.Penalties = nil, nil, [4]int{}
	d.Undo, d.UndoVote, d.Rematch = nil, nil, [4]bool{}
	d.setDeadline(now)
}

func randSeed() uint64 {
	var bytes [8]byte
	rand.Read(bytes[:])
	var seed uint64
	for _, b := range bytes {
		seed = seed<<8 | uint64(b)
	}
	return seed
}

func (d *roomState) setDeadline(now time.Time) {
	d.Deadline = time.Time{}
	if d.Game.Phase != game.Finished && d.Settings.Timer != "off" && d.Settings.Seats[d.Game.Current] == bot.Human {
		d.Deadline = now.Add(time.Duration(d.Settings.Seconds) * time.Second)
	}
}

func (d *roomState) move(action game.Action, now time.Time) error {
	next := *d.Game
	effects, err := next.ApplyWithEffects(action)
	if err != nil {
		return errInvalid
	}
	visual := MoveVisual{Seat: d.Game.Current, Action: action, Effects: effects}
	if action.Kind == "draft" {
		if action.Source == game.Center {
			visual.Taken = int(d.Game.Middle[action.Color-1])
		} else {
			visual.Leftovers = d.Game.Factories[action.Source]
			visual.Taken = int(visual.Leftovers[action.Color-1])
			visual.Leftovers[action.Color-1] = 0
		}
	}
	d.Visuals = append(append([]MoveVisual{}, d.Visuals[max(0, len(d.Visuals)-31):]...), visual)
	for _, effect := range effects {
		if effect.Kind == "penalty" {
			d.Penalties[effect.Seat] -= effect.Points
		}
	}
	d.Game = &next
	d.setDeadline(now)
	if next.Phase == game.Finished {
		result := Result{ID: d.GameID, Winners: next.Winners}
		for i := range next.Players {
			result.Scores = append(result.Scores, next.Boards[i].Score)
			breakdown := next.Boards[i].Breakdown()
			breakdown.Penalties = d.Penalties[i]
			result.Breakdown = append(result.Breakdown, breakdown)
		}
		d.History = append(append([]Result{}, d.History...), result)
		d.Undo, d.UndoVote = nil, nil
	}
	return nil
}

func (s *Service) Run(ctx context.Context) {
	defer s.jobs.Wait()
	ticker := time.NewTicker(150 * time.Millisecond)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			for _, r := range s.roomsList() {
				s.advance(ctx, r)
			}
		}
	}
}

func (s *Service) advance(ctx context.Context, r *room) {
	if !r.mu.TryLock() {
		return
	}
	defer r.mu.Unlock()
	d, now := r.data, s.now()
	if d.UndoVote != nil && !now.Before(d.UndoVote.Until) {
		d.UndoVote = nil
		_ = s.commit(r, d, "undo_expired", "", nil)
		return
	}
	if r.searching || d.Game == nil || d.Game.Phase == game.Finished {
		return
	}
	level := d.Settings.Seats[d.Game.Current]
	kind := "bot"
	if level == bot.Human {
		if d.Settings.Timer != "hard" || d.Deadline.IsZero() || now.Before(d.Deadline) {
			return
		}
		level, kind = bot.Easy, "timeout"
	}
	select {
	case s.workers <- struct{}{}:
	default:
		return
	}
	r.searching = true
	revision, state := r.revision, *d.Game
	s.jobs.Go(func() {
		defer func() { <-s.workers }()
		budget, simulations := 350*time.Millisecond, 500
		if level == bot.Expert {
			budget, simulations = 950*time.Millisecond, 1800
		}
		search, cancel := context.WithTimeout(ctx, budget)
		defer cancel()
		action := bot.Choose(search, state, level, randSeed(), simulations)
		s.applyAutomatic(ctx, r, revision, kind, action)
	})
}

func (s *Service) applyAutomatic(ctx context.Context, r *room, revision uint64, kind string, action game.Action) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.searching = false
	if r.revision != revision || ctx.Err() != nil {
		return
	}
	next := r.data
	if err := next.move(action, s.now()); err != nil {
		return
	}
	_ = s.commit(r, next, kind, "", action)
}
