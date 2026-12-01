package server

import (
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/gorilla/websocket"
	"github.com/maintainer64/azul/internal/bot"
	"github.com/maintainer64/azul/internal/game"
)

const sessionCookie = "azul_session"

func (s *Service) Handler(assets fs.FS, secureCookies bool) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("ok\n"))
	})
	mux.HandleFunc("POST /api/session", func(w http.ResponseWriter, r *http.Request) {
		token := session(r)
		if token == "" {
			token = randomID()
		}
		http.SetCookie(w, &http.Cookie{Name: sessionCookie, Value: token, Path: "/", HttpOnly: true, Secure: secureCookies || r.TLS != nil, SameSite: http.SameSiteLaxMode, MaxAge: 365 * 24 * 3600})
		jsonResponse(w, http.StatusOK, map[string]bool{"ready": true})
	})
	mux.HandleFunc("GET /api/rooms", s.listHTTP)
	mux.HandleFunc("POST /api/rooms", s.createHTTP)
	mux.HandleFunc("GET /api/rooms/{id}", s.snapshotHTTP)
	mux.HandleFunc("POST /api/rooms/{id}/join", s.joinHTTP)
	mux.HandleFunc("GET /api/rooms/{id}/ws", s.socketHTTP)
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) { writeError(w, http.StatusNotFound, "not_found") })
	files := http.FileServerFS(assets)
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		path := strings.TrimPrefix(r.URL.Path, "/")
		if path != "" && strings.Contains(path, ".") {
			files.ServeHTTP(w, r)
			return
		}
		data, err := fs.ReadFile(assets, "index.html")
		if err != nil {
			http.Error(w, "Build the web client first", http.StatusServiceUnavailable)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		_, _ = w.Write(data)
	})
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "same-origin")
		if strings.HasPrefix(r.URL.Path, "/api/") {
			w.Header().Set("Cache-Control", "no-store")
			if r.Method == http.MethodPost && !sameOrigin(r) {
				writeError(w, http.StatusForbidden, "forbidden")
				return
			}
		}
		mux.ServeHTTP(w, r)
	})
}

func sameOrigin(r *http.Request) bool {
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true
	}
	parsed, err := url.Parse(origin)
	return err == nil && (parsed.Scheme == "http" || parsed.Scheme == "https") && strings.EqualFold(parsed.Host, r.Host)
}

func validID(id string) bool {
	if len(id) != 32 {
		return false
	}
	_, err := hex.DecodeString(id)
	return err == nil
}

func validText(value string, size int) bool {
	if strings.TrimSpace(value) == "" || utf8.RuneCountInString(value) > size {
		return false
	}
	for _, ch := range value {
		if unicode.IsControl(ch) {
			return false
		}
	}
	return true
}

func session(r *http.Request) string {
	cookie, err := r.Cookie(sessionCookie)
	if err != nil || !validID(cookie.Value) {
		return ""
	}
	return cookie.Value
}

func jsonResponse(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(data)
}

func writeError(w http.ResponseWriter, status int, code string) {
	jsonResponse(w, status, map[string]string{"error": code})
}

func writeServiceError(w http.ResponseWriter, err error) {
	status := http.StatusBadRequest
	switch {
	case errors.Is(err, errForbidden):
		status = http.StatusForbidden
	case errors.Is(err, errStorage):
		status = http.StatusServiceUnavailable
	}
	writeError(w, status, err.Error())
}

func decode(w http.ResponseWriter, r *http.Request, to any) bool {
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192))
	decoder.DisallowUnknownFields()
	if decoder.Decode(to) != nil || decoder.Decode(new(any)) != io.EOF {
		writeError(w, http.StatusBadRequest, "invalid_command")
		return false
	}
	return true
}

type roomListing struct {
	ID      string       `json:"id"`
	Name    string       `json:"name"`
	Rules   game.Ruleset `json:"rules"`
	Players int          `json:"players"`
	Free    int          `json:"free"`
	Status  string       `json:"status"`
	Mine    bool         `json:"mine"`
}

func (s *Service) listHTTP(w http.ResponseWriter, r *http.Request) {
	list := []roomListing{}
	sessionID := session(r)
	for _, room := range s.roomsList() {
		room.mu.Lock()
		d := &room.data
		mine := d.seat(sessionID) >= 0
		if !d.Private || mine {
			item := roomListing{ID: room.id, Name: d.Name, Rules: d.Settings.Rules, Players: len(d.Settings.Seats), Status: "waiting", Mine: mine}
			if d.Game == nil {
				for i, level := range d.Settings.Seats {
					if level == bot.Human && d.Sessions[i] == "" {
						item.Free++
					}
				}
			} else {
				item.Status = "playing"
				if d.Game.Phase == game.Finished {
					item.Status = "finished"
				}
			}
			list = append(list, item)
		}
		room.mu.Unlock()
	}
	sort.Slice(list, func(i, j int) bool {
		if list[i].Mine != list[j].Mine {
			return list[i].Mine
		}
		if list[i].Free != list[j].Free {
			return list[i].Free > list[j].Free
		}
		if list[i].Name != list[j].Name {
			return list[i].Name < list[j].Name
		}
		return list[i].ID < list[j].ID
	})
	jsonResponse(w, http.StatusOK, list)
}

func (s *Service) createHTTP(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Name     string   `json:"name"`
		Nickname string   `json:"nickname"`
		Private  bool     `json:"private"`
		Settings Settings `json:"settings"`
	}
	token := session(r)
	if token == "" {
		writeServiceError(w, errForbidden)
		return
	}
	if !decode(w, r, &input) {
		return
	}
	input.Name, input.Nickname = strings.TrimSpace(input.Name), strings.TrimSpace(input.Nickname)
	if !validText(input.Name, 60) || !validText(input.Nickname, 24) {
		writeServiceError(w, errInvalid)
		return
	}
	room, err := s.create(input.Name, input.Nickname, token, input.Private, input.Settings)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	view, _, _ := room.snapshot(token, "", s.now())
	jsonResponse(w, http.StatusCreated, view)
}

func (s *Service) snapshotHTTP(w http.ResponseWriter, r *http.Request) {
	room := s.room(r.PathValue("id"))
	if room == nil {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	view, _, err := room.snapshot(session(r), r.URL.Query().Get("watch"), s.now())
	if err != nil {
		writeServiceError(w, err)
		return
	}
	jsonResponse(w, http.StatusOK, view)
}

func (s *Service) joinHTTP(w http.ResponseWriter, r *http.Request) {
	room := s.room(r.PathValue("id"))
	if room == nil {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	token := session(r)
	if token == "" {
		writeServiceError(w, errForbidden)
		return
	}
	var input struct {
		Nickname string `json:"nickname"`
		Invite   string `json:"invite"`
	}
	if !decode(w, r, &input) {
		return
	}
	input.Nickname = strings.TrimSpace(input.Nickname)
	if !validText(input.Nickname, 24) {
		writeServiceError(w, errInvalid)
		return
	}
	if err := s.join(room, token, input.Nickname, input.Invite); err != nil {
		writeServiceError(w, err)
		return
	}
	view, _, _ := room.snapshot(token, "", s.now())
	jsonResponse(w, http.StatusOK, view)
}

type socketEvent struct {
	Type      string    `json:"type"`
	Snapshot  *Snapshot `json:"snapshot,omitempty"`
	Error     string    `json:"error,omitempty"`
	CommandID string    `json:"commandId,omitempty"`
}

var upgrader = websocket.Upgrader{CheckOrigin: sameOrigin}

func (s *Service) socketHTTP(w http.ResponseWriter, r *http.Request) {
	room := s.room(r.PathValue("id"))
	if room == nil {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	token, watch := session(r), r.URL.Query().Get("watch")
	view, changed, err := room.snapshot(token, watch, s.now())
	if err != nil {
		writeServiceError(w, err)
		return
	}
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	defer conn.Close()
	conn.SetReadLimit(8192)
	_ = conn.SetReadDeadline(time.Now().Add(50 * time.Second))
	conn.SetPongHandler(func(string) error { return conn.SetReadDeadline(time.Now().Add(50 * time.Second)) })

	done := make(chan struct{})
	defer close(done)
	readDone := make(chan struct{})
	replies := make(chan socketEvent, 1)
	go func() {
		defer close(readDone)
		for {
			var cmd Command
			if conn.ReadJSON(&cmd) != nil {
				return
			}
			err := errForbidden
			if watch == "" {
				err = s.command(room, token, cmd)
			}
			event := socketEvent{Type: "ack", CommandID: cmd.ID}
			if err != nil {
				event.Type, event.Error = "error", err.Error()
			}
			select {
			case replies <- event:
			case <-done:
				return
			}
		}
	}()
	write := func(event socketEvent) error {
		_ = conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
		return conn.WriteJSON(event)
	}
	if write(socketEvent{Type: "snapshot", Snapshot: &view}) != nil {
		return
	}
	ping := time.NewTicker(20 * time.Second)
	defer ping.Stop()
	for {
		select {
		case <-readDone:
			return
		case <-r.Context().Done():
			return
		case <-ping.C:
			if conn.WriteControl(websocket.PingMessage, nil, time.Now().Add(5*time.Second)) != nil {
				return
			}
		case event := <-replies:
			view, changed, err = room.snapshot(token, watch, s.now())
			if err != nil || write(socketEvent{Type: "snapshot", Snapshot: &view}) != nil || write(event) != nil {
				return
			}
		case <-changed:
			view, changed, err = room.snapshot(token, watch, s.now())
			if err != nil || write(socketEvent{Type: "snapshot", Snapshot: &view}) != nil {
				return
			}
		}
	}
}
