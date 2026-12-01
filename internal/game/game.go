// Package game implements the rules independently of rooms, clocks and storage.
package game

import (
	"errors"
	"math/rand/v2"
	"slices"
)

type Ruleset string

const (
	Classic Ruleset = "classic"
	Gray    Ruleset = "gray"
)

type Phase string

const (
	Draft    Phase = "draft"
	Wall     Phase = "wall"
	Finished Phase = "finished"
)

const (
	Center = 9
	Floor  = 5
	Marker = 6
)

type Action struct {
	Kind   string `json:"kind"`
	Source int    `json:"source"`
	Color  int    `json:"color"`
	Row    int    `json:"row"`
	Col    int    `json:"col"`
}

type Board struct {
	Wall    [5][5]uint8 `json:"wall"`
	Pattern [5]uint8    `json:"pattern"`
	Count   [5]uint8    `json:"count"`
	Floor   [7]uint8    `json:"floor"`
	Score   int         `json:"score"`
}

type State struct {
	Rules                                         Ruleset
	Phase                                         Phase
	Boards                                        [4]Board
	Factories                                     [9][5]uint8
	Middle                                        [5]uint8
	Bag                                           [5]uint8
	Discard                                       [5]uint8
	Players, Current, Starter, NextStarter, Round int
	Marker                                        bool
	Random                                        uint64
	Winners                                       []int
	effects                                       *[]Effect
}

type Effect struct {
	Kind   string `json:"kind"`
	Seat   int    `json:"seat"`
	Row    int    `json:"row"`
	Col    int    `json:"col"`
	Tile   uint8  `json:"tile"`
	Points int    `json:"points"`
}
type ScoreBreakdown struct {
	Rows      int `json:"rows"`
	Columns   int `json:"columns"`
	Colors    int `json:"colors"`
	Penalties int `json:"penalties"`
}

func (s *State) emit(effect Effect) {
	if s.effects != nil {
		*s.effects = append(*s.effects, effect)
	}
}

func (s *State) ApplyWithEffects(a Action) ([]Effect, error) {
	var effects []Effect
	s.effects = &effects
	err := s.Apply(a)
	s.effects = nil
	return effects, err
}

type Observation struct {
	Rules     Ruleset    `json:"rules"`
	Phase     Phase      `json:"phase"`
	Boards    []Board    `json:"boards"`
	Factories [][5]uint8 `json:"factories"`
	Middle    [5]uint8   `json:"middle"`
	Current   int        `json:"current"`
	Round     int        `json:"round"`
	Marker    bool       `json:"marker"`
	Winners   []int      `json:"winners"`
	Legal     []Action   `json:"legal"`
}

func New(players int, rules Ruleset, seed uint64) (State, error) {
	if players < 2 || players > 4 || (rules != Classic && rules != Gray) {
		return State{}, errors.New("invalid game settings")
	}
	s := State{Players: players, Rules: rules, Random: seed, Bag: [5]uint8{20, 20, 20, 20, 20}}
	s.Starter = s.sample(players)
	s.refill()
	return s, nil
}

func (s State) Observe(seat int) Observation {
	view := Observation{Rules: s.Rules, Phase: s.Phase, Boards: s.Boards[:s.Players],
		Factories: s.Factories[:s.factoryCount()], Middle: s.Middle, Current: s.Current,
		Round: s.Round, Marker: s.Marker, Winners: s.Winners}
	if seat == s.Current {
		view.Legal = s.Legal()
	}
	return view
}

func (s State) factoryCount() int { return 2*s.Players + 1 }

func (s *State) sample(n int) int {
	s.Random++
	return rand.New(rand.NewPCG(s.Random, 0x96f02fb61230)).IntN(n)
}

func (s *State) refill() {
	s.Phase, s.Current, s.NextStarter, s.Marker = Draft, s.Starter, s.Starter, true
	s.Round++
	for i := range s.factoryCount() {
		for range 4 {
			total := count(s.Bag)
			if total == 0 {
				s.Bag, s.Discard = s.Discard, [5]uint8{}
				total = count(s.Bag)
			}
			if total == 0 {
				return
			}
			ticket := s.sample(total)
			for color, remaining := range s.Bag {
				ticket -= int(remaining)
				if ticket < 0 {
					s.Bag[color]--
					s.Factories[i][color]++
					break
				}
			}
		}
	}
}

func count(tiles [5]uint8) int {
	return int(tiles[0]) + int(tiles[1]) + int(tiles[2]) + int(tiles[3]) + int(tiles[4])
}

func (s State) Legal() []Action {
	var actions []Action
	board := s.Boards[s.Current]
	switch s.Phase {
	case Draft:
		for source := range s.factoryCount() + 1 {
			tiles := s.Middle
			if source < s.factoryCount() {
				tiles = s.Factories[source]
			}
			for color, quantity := range tiles {
				if quantity == 0 {
					continue
				}
				tile := uint8(color + 1)
				from := source
				if source == s.factoryCount() {
					from = Center
				}
				for row := range 5 {
					if board.canDraft(row, tile) {
						actions = append(actions, Action{Kind: "draft", Source: from, Color: color + 1, Row: row})
					}
				}
				actions = append(actions, Action{Kind: "draft", Source: from, Color: color + 1, Row: Floor})
			}
		}
	case Wall:
		for row := range 5 {
			if int(board.Count[row]) != row+1 {
				continue
			}
			for col := range 5 {
				if board.canPlace(row, col, board.Pattern[row]) {
					actions = append(actions, Action{Kind: "wall", Row: row, Col: col})
				}
			}
			return actions
		}
	}
	return actions
}

func (b Board) canPlace(row, col int, tile uint8) bool {
	if b.Wall[row][col] != 0 || slices.Contains(b.Wall[row][:], tile) {
		return false
	}
	for _, line := range b.Wall {
		if line[col] == tile {
			return false
		}
	}
	return true
}

func (b Board) canDraft(row int, tile uint8) bool {
	return int(b.Count[row]) < row+1 && (b.Count[row] == 0 || b.Pattern[row] == tile) &&
		!slices.Contains(b.Wall[row][:], tile)
}

func (s State) permits(a Action) bool {
	board := s.Boards[s.Current]
	switch s.Phase {
	case Draft:
		if a.Kind != "draft" || a.Color < 1 || a.Color > 5 || a.Row < 0 || a.Row > Floor || a.Col != 0 {
			return false
		}
		var tiles [5]uint8
		switch {
		case a.Source == Center:
			tiles = s.Middle
		case a.Source >= 0 && a.Source < s.factoryCount():
			tiles = s.Factories[a.Source]
		default:
			return false
		}
		return tiles[a.Color-1] > 0 && (a.Row == Floor || board.canDraft(a.Row, uint8(a.Color)))
	case Wall:
		if a.Kind != "wall" || a.Color != 0 || a.Source != 0 || a.Row < 0 || a.Row >= 5 || a.Col < 0 || a.Col >= 5 {
			return false
		}
		for row := range 5 {
			if int(board.Count[row]) == row+1 {
				return a.Row == row && board.canPlace(row, a.Col, board.Pattern[row])
			}
		}
	}
	return false
}

func (s *State) Apply(action Action) error {
	if !s.permits(action) {
		return errors.New("illegal action")
	}
	switch action.Kind {
	case "draft":
		s.draft(action)
	case "wall":
		s.place(s.Current, action.Row, action.Col)
		s.advanceWall()
	}
	return nil
}

func (s *State) draft(a Action) {
	board := &s.Boards[s.Current]
	color := uint8(a.Color)
	var quantity int
	if a.Source == Center {
		quantity = int(s.Middle[color-1])
		s.Middle[color-1] = 0
		if s.Marker {
			s.Marker, s.NextStarter = false, s.Current
			s.drop(board, Marker, 1)
		}
	} else {
		tiles := s.Factories[a.Source]
		quantity = int(tiles[color-1])
		tiles[color-1] = 0
		for i, n := range tiles {
			s.Middle[i] += n
		}
		s.Factories[a.Source] = [5]uint8{}
	}
	if a.Row < Floor {
		fit := min(quantity, a.Row+1-int(board.Count[a.Row]))
		board.Pattern[a.Row] = color
		board.Count[a.Row] += uint8(fit)
		quantity -= fit
	}
	s.drop(board, color, quantity)
	if count(s.Middle) > 0 {
		s.Current = (s.Current + 1) % s.Players
		return
	}
	for _, tiles := range s.Factories[:s.factoryCount()] {
		if count(tiles) > 0 {
			s.Current = (s.Current + 1) % s.Players
			return
		}
	}
	s.Phase, s.Current = Wall, s.Starter
	s.advanceWall()
}

func (s *State) drop(board *Board, tile uint8, quantity int) {
	for i, cell := range board.Floor {
		if quantity == 0 {
			return
		}
		if cell == 0 {
			board.Floor[i] = tile
			quantity--
		}
	}
	if tile != Marker {
		s.Discard[tile-1] += uint8(quantity)
	}
}

func (s *State) advanceWall() {
	for offset := (s.Current - s.Starter + s.Players) % s.Players; offset < s.Players; offset++ {
		s.Current = (s.Starter + offset) % s.Players
		board := &s.Boards[s.Current]
		for row := range 5 {
			if int(board.Count[row]) != row+1 {
				continue
			}
			if s.Rules == Classic {
				s.place(s.Current, row, (int(board.Pattern[row])-1+row)%5)
				continue
			}
			if len(s.Legal()) > 0 {
				return
			}
			s.drop(board, board.Pattern[row], int(board.Count[row]))
			board.Pattern[row], board.Count[row] = 0, 0
		}
	}
	s.endRound()
}

func (s *State) place(seat, row, col int) {
	board := &s.Boards[seat]
	tile := board.Pattern[row]
	board.Wall[row][col] = tile
	s.Discard[tile-1] += board.Count[row] - 1
	board.Pattern[row], board.Count[row] = 0, 0
	points := s.WallPoints(seat, row, col)
	board.Score += points
	s.emit(Effect{Kind: "wall", Seat: seat, Row: row, Col: col, Tile: tile, Points: points})
}

func (s State) WallPoints(seat, row, col int) int {
	board := s.Boards[seat]
	h, v := 1, 1
	for c := col - 1; c >= 0 && board.Wall[row][c] > 0; c-- {
		h++
	}
	for c := col + 1; c < 5 && board.Wall[row][c] > 0; c++ {
		h++
	}
	for r := row - 1; r >= 0 && board.Wall[r][col] > 0; r-- {
		v++
	}
	for r := row + 1; r < 5 && board.Wall[r][col] > 0; r++ {
		v++
	}
	if h > 1 && v > 1 {
		return h + v
	}
	return max(h, v)
}

func (board Board) Breakdown() ScoreBreakdown {
	var result ScoreBreakdown
	var colors [6]int
	for i := range 5 {
		row, col := true, true
		for j := range 5 {
			tile := board.Wall[i][j]
			row = row && tile != 0
			col = col && board.Wall[j][i] != 0
			colors[tile]++
		}
		if row {
			result.Rows += 2
		}
		if col {
			result.Columns += 7
		}
	}
	for _, n := range colors[1:] {
		if n == 5 {
			result.Colors += 10
		}
	}
	return result
}

func bonuses(board Board) (rows, points int) {
	b := board.Breakdown()
	return b.Rows / 2, b.Rows + b.Columns + b.Colors
}

func (s *State) endRound() {
	s.emit(Effect{Kind: "round", Seat: -1})
	ended := false
	for i := range s.Players {
		board := &s.Boards[i]
		previous := board.Score
		for j, tile := range board.Floor {
			if tile == 0 {
				break
			}
			board.Score -= [...]int{1, 1, 2, 2, 2, 3, 3}[j]
			if tile != Marker {
				s.Discard[tile-1]++
			}
		}
		board.Floor, board.Score = [7]uint8{}, max(0, board.Score)
		if delta := board.Score - previous; delta != 0 {
			s.emit(Effect{Kind: "penalty", Seat: i, Points: delta})
		}
		rows, _ := bonuses(*board)
		ended = ended || rows > 0
	}
	if !ended {
		s.Starter = s.NextStarter
		s.refill()
		// Guard against an exhausted supply when no placement can finish the match.
		if count(s.Factories[0]) > 0 {
			return
		}
	}
	s.Phase, s.Marker = Finished, false
	best, mostRows := -1, -1
	for i := range s.Players {
		board := &s.Boards[i]
		rows, points := bonuses(*board)
		board.Score += points
		if points > 0 {
			s.emit(Effect{Kind: "bonus", Seat: i, Points: points})
		}
		if board.Score > best || (board.Score == best && rows > mostRows) {
			best, mostRows = board.Score, rows
			s.Winners = nil
		}
		if board.Score == best && rows == mostRows {
			s.Winners = append(s.Winners, i)
		}
	}
}
