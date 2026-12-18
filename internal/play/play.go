// Package play adapts each rules engine to the room protocol. A move index is
// meaningful only for one revision. Legal moves must be ordered deterministically.
package play

import (
	"context"
	"errors"
	"slices"
	"time"

	"github.com/maintainer64/azul/internal/bot"
	"github.com/maintainer64/azul/internal/game"
)

type ID string

const (
	Azul   ID = "azul"
	Duel   ID = "duel"
	Garden ID = "garden"
	China  ID = "china"
	North  ID = "north"
	Quilt  ID = "quilt"
	Cats   ID = "cats"
	Valley ID = "valley"
	Glass  ID = "glass"
	Stones ID = "stones"
	Coral  ID = "coral"
	Moon   ID = "moon"
	City   ID = "city"
	Lights ID = "lights"
	Wild   ID = "wild"
)

type Spec struct {
	ID      ID     `json:"id"`
	Name    string `json:"name"`
	Max     int    `json:"max"`
	Size    int    `json:"size"`
	Rounds  int    `json:"rounds"`
	Minutes int    `json:"minutes"`
}

var Catalog = []Spec{
	{Azul, "Азул", 4, 5, 0, 30},
	{Duel, "Солнце и Луна", 2, 4, 8, 10},
	{Garden, "Летний сад", 4, 4, 16, 20},
	{China, "Синий фарфор", 4, 5, 19, 20},
	{North, "Северная роспись", 4, 4, 16, 15},
	{Quilt, "Лоскуты", 2, 6, 11, 20},
	{Cats, "Кошкин плед", 4, 5, 18, 20},
	{Valley, "Заповедник", 4, 4, 20, 25},
	{Glass, "Витраж", 4, 4, 16, 20},
	{Stones, "Круг самоцветов", 4, 5, 20, 20},
	{Coral, "Коралловый сад", 4, 4, 20, 20},
	{Moon, "Лунная тропа", 4, 5, 18, 15},
	{City, "Город террас", 4, 5, 16, 25},
	{Lights, "Огни на воде", 4, 4, 16, 15},
	{Wild, "Дикий край", 4, 5, 18, 20},
}

func Lookup(id ID) (Spec, bool) {
	for _, spec := range Catalog {
		if spec.ID == id {
			return spec, true
		}
	}
	return Spec{}, false
}

func Valid(id ID, n int, rules game.Ruleset) bool {
	spec, ok := Lookup(id)
	if !ok || n < 2 || n > spec.Max {
		return false
	}
	if id == Azul {
		return rules == game.Classic || rules == game.Gray
	}
	return rules == ""
}

type Position struct {
	Azul     *game.State `json:",omitempty"`
	Workshop *Workshop   `json:",omitempty"`
}

func New(id ID, n int, rules game.Ruleset, seed uint64) *Position {
	if !Valid(id, n, rules) {
		return nil
	}
	if id == Azul {
		s, _ := game.New(n, rules, seed)
		return &Position{Azul: &s}
	}
	spec, _ := Lookup(id)
	return &Position{Workshop: newWorkshop(spec, n, seed)}
}

type Move struct {
	Source   int   `json:"source"`
	Color    int   `json:"color,omitempty"`
	Cell     int   `json:"cell"`
	Rotation int   `json:"rotation,omitempty"`
	Cells    []int `json:"cells,omitempty"`
	Points   int   `json:"points,omitempty"`
}

func azulMove(a game.Action) Move {
	m := Move{Source: a.Source, Color: a.Color, Cell: a.Row}
	if a.Kind == "wall" {
		m.Cell = a.Row*5 + a.Col
	}
	return m
}

type View struct {
	Current  int               `json:"current"`
	Phase    game.Phase        `json:"phase"`
	Round    int               `json:"round"`
	Winners  []int             `json:"winners"`
	Scores   []int             `json:"scores"`
	Legal    []Move            `json:"legal"`
	Azul     *game.Observation `json:"azul,omitempty"`
	Table    *Table            `json:"table,omitempty"`
	Patterns [][]int           `json:"patterns,omitempty"`
}

func (p *Position) Current() int {
	if p.Azul != nil {
		return p.Azul.Current
	}
	return p.Workshop.Current
}

func (p *Position) Round() int {
	if p.Azul != nil {
		return p.Azul.Round
	}
	return p.Workshop.Round
}

func (p *Position) Finished() bool {
	if p.Azul != nil {
		return p.Azul.Phase == game.Finished
	}
	return len(p.Workshop.Winners) > 0
}

func (p *Position) Observe(seat int) View {
	if a := p.Azul; a != nil {
		observation := a.Observe(-1)
		v := View{Current: a.Current, Phase: a.Phase, Round: a.Round, Winners: a.Winners, Azul: &observation}
		for i := range a.Players {
			v.Scores = append(v.Scores, a.Boards[i].Score)
		}
		if seat == a.Current {
			for _, action := range a.Legal() {
				v.Legal = append(v.Legal, azulMove(action))
			}
		}
		return v
	}
	w := p.Workshop
	v := View{Current: w.Current, Phase: "place", Round: w.Round, Winners: w.Winners, Scores: w.Scores[:w.Players], Table: &w.Table}
	if w.Spec.ID == Quilt {
		// A spectator sees the same shapes even without an active player's legal moves.
		for _, p := range w.Table.Market {
			v.Patterns = append(v.Patterns, footprint(p.Value, 0, 0, &Board{}))
		}
	}
	if p.Finished() {
		v.Phase = game.Finished
	} else if seat == w.Current {
		v.Legal = w.legal()
	}
	return v
}

// Next leaves the previous position intact for undo, observers and failed saves.
func (p *Position) Next(index int) (*Position, Move, error) {
	invalid := errors.New("illegal move")
	if index < 0 || p.Finished() {
		return nil, Move{}, invalid
	}
	if p.Azul != nil {
		a := *p.Azul
		legal := a.Legal()
		if index >= len(legal) {
			return nil, Move{}, invalid
		}
		if err := a.Apply(legal[index]); err != nil {
			return nil, Move{}, err
		}
		return &Position{Azul: &a}, azulMove(legal[index]), nil
	}
	w := *p.Workshop
	moves := w.legal()
	if index >= len(moves) {
		return nil, Move{}, invalid
	}
	w.apply(moves[index])
	return &Position{Workshop: &w}, moves[index], nil
}

func (p *Position) Choose(ctx context.Context, level bot.Level, seed uint64) int {
	if p.Finished() {
		return -1
	}
	if p.Azul != nil {
		budget, simulations := 350*time.Millisecond, 500
		if level == bot.Expert {
			budget, simulations = 950*time.Millisecond, 1800
		}
		search, cancel := context.WithTimeout(ctx, budget)
		defer cancel()
		action := bot.Choose(search, *p.Azul, level, seed, simulations)
		return slices.Index(p.Azul.Legal(), action)
	}
	return p.Workshop.choose(ctx, level, seed)
}
