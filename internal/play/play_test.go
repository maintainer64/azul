package play

import (
	"context"
	"encoding/json"
	"reflect"
	"slices"
	"testing"

	"github.com/maintainer64/azul/internal/bot"
	"github.com/maintainer64/azul/internal/game"
)

func TestCompleteGames(t *testing.T) {
	for _, spec := range Catalog {
		t.Run(string(spec.ID), func(t *testing.T) {
			rules := game.Ruleset("")
			if spec.ID == Azul {
				rules = game.Classic
			}
			if Valid(spec.ID, spec.Max+1, rules) || Valid(spec.ID, 1, rules) {
				t.Fatal("invalid seats accepted")
			}
			for n := 2; n <= spec.Max; n++ {
				p := New(spec.ID, n, rules, uint64(n+10))
				moves := 0
				for ; !p.Finished(); moves++ {
					v := p.Observe(p.Current())
					if len(p.Observe(-1).Legal) != 0 || len(v.Legal) == 0 || moves > 600 {
						t.Fatalf("invalid state on move %d", moves)
					}
					if _, _, err := p.Next(len(v.Legal)); err == nil {
						t.Fatal("out-of-bounds move accepted")
					}
					level := []bot.Level{bot.Easy, bot.Normal, bot.Hard, bot.Expert}[moves%4]
					if spec.ID == Azul {
						level = bot.Normal
					}
					idx := p.Choose(context.Background(), level, uint64(41+moves))
					before, _ := json.Marshal(p)
					next, applied, err := p.Next(idx)
					if err != nil {
						t.Fatal(err)
					}
					if !reflect.DeepEqual(applied, v.Legal[idx]) {
						t.Fatal("incorrect applied move")
					}
					after, _ := json.Marshal(p)
					if !slices.Equal(before, after) {
						t.Fatal("mutated previous position")
					}
					var copy Position
					if err := json.Unmarshal(before, &copy); err != nil || !reflect.DeepEqual(copy.Observe(p.Current()), v) {
						t.Fatal("persistence changed move order or view")
					}
					if p.Workshop != nil && next.Workshop.Scores[v.Current]-v.Scores[v.Current] != v.Legal[idx].Points {
						t.Fatal("wrong score preview")
					}
					p = next
				}
				if spec.Rounds != 0 && moves != spec.Rounds*n {
					t.Fatal("incorrect duration")
				}
				v := p.Observe(0)
				if len(v.Winners) == 0 || len(v.Legal) != 0 {
					t.Fatal("incorrect final state")
				}
				for _, seat := range v.Winners {
					if v.Scores[seat] != slices.Max(v.Scores) {
						t.Fatal("incorrect winner")
					}
				}
			}
		})
	}
}

func TestScoring(t *testing.T) {
	cases := []struct {
		id                ID
		placed            map[int]int
		cell, color, want int
	}{
		{Duel, map[int]int{0: 1, 1: 2}, 2, 2, 7},
		{Garden, map[int]int{0: 1, 1: 2, 4: 3}, 5, 4, 8},
		{China, map[int]int{0: 1, 24: 1}, 4, 1, 8},
		{North, map[int]int{0: 1, 5: 2}, 1, 2, 6},
		{Quilt, map[int]int{0: 1, 1: 1, 6: 1}, 7, 2, 2},
		{Cats, map[int]int{1: 1, 5: 1}, 11, 1, 9},
		{Valley, map[int]int{0: 1, 1: 2, 4: 3}, 0, 1, 7},
		{Glass, map[int]int{1: 2}, 0, 1, 6},
	}
	for _, tc := range cases {
		w := New(tc.id, 2, "", 6).Workshop
		for c, color := range tc.placed {
			w.board()[c] = Piece{color, 1}
		}
		if tc.id == Duel {
			w.Scores[0] = duelScore(w.board(), 1)
		}
		w.Table.Market[0] = Piece{tc.color, 6}
		got := w.points(w.board(), Move{Cell: tc.cell, Color: tc.color, Cells: []int{tc.cell}})
		if got != tc.want {
			t.Errorf("%s got %d want %d", tc.id, got, tc.want)
		}
	}
}

func TestBlockedGlassAndRotation(t *testing.T) {
	w := New(Glass, 2, "", 42).Workshop
	for i := range 15 {
		w.board()[i] = Piece{1, 2}
	}
	for i := range 4 {
		w.Table.Market[i] = Piece{1, 5}
	}
	if m := w.legal(); len(m) != 4 || m[0].Cell != -1 {
		t.Fatal("blocked turn must allow exchange")
	}
	if footprint(2, 0, 5, &Board{}) != nil || !slices.Equal(footprint(2, 1, 5, &Board{}), []int{5, 11, 17}) {
		t.Fatal("rotation crosses edge")
	}
}

// Give both players the same choices every round. They mirror each other on
// private boards. On the shared board they alternate across each row.
func TestSharedWins(t *testing.T) {
	for _, spec := range Catalog {
		if spec.ID == Azul {
			continue
		}
		t.Run(string(spec.ID), func(t *testing.T) {
			w := New(spec.ID, 2, "", 36).Workshop
			for i := range spec.Rounds {
				if spec.ID == Duel {
					w.Table.Market[0].Color = 1 + i%4
				}
				market := w.Table.Market
				w.apply(w.legal()[0])
				w.Table.Market = market
				w.apply(w.legal()[0])
			}
			if !slices.Equal(w.Winners, []int{0, 1}) || w.Scores[0] != w.Scores[1] {
				t.Fatalf("tie not shared: %+v / %v", w.Scores, w.Winners)
			}
		})
	}
}

func TestWorldRules(t *testing.T) {
	get := func(id ID) *Workshop { return New(id, 2, "", 9).Workshop }
	t.Run("quarter turns", func(t *testing.T) {
		w := get(Stones)
		if moves := w.legal(); len(moves) != 16 || moves[0].Cell != 7 {
			t.Fatalf("grow from center: %v", moves)
		}
		b := w.board()
		for _, i := range []int{11, 13, 17} {
			b[i] = Piece{1, 1}
		}
		if w.points(b, Move{Cell: 7, Color: 1}) != 11 {
			t.Fatal("incomplete orbit bonus")
		}
	})
	t.Run("coral support", func(t *testing.T) {
		w := get(Coral)
		b := w.board()
		b[0] = Piece{2, 1}
		if w.fits(b, 0, Piece{1, 1}) {
			t.Fatal("isolated stack")
		}
		b[1] = Piece{1, 2}
		if !w.fits(b, 0, Piece{1, 1}) || w.fits(b, 0, Piece{2, 1}) || w.points(b, Move{Cell: 0, Color: 1}) != 4 {
			t.Fatal("layer and color")
		}
		b[0].Value, b[1].Value = 3, 3
		if w.fits(b, 0, Piece{1, 1}) {
			t.Fatal("fourth layer")
		}
	})
	t.Run("moon path and restart", func(t *testing.T) {
		w := get(Moon)
		w.Round = 3
		b := w.board()
		b[5], b[0] = Piece{1, 1}, Piece{4, 2}
		if len(w.legal()) != 4 || w.legal()[0].Cell != 1 || w.points(b, Move{Cell: 1, Color: 1}) != 6 {
			t.Fatal("wrap phase or diagonal")
		}
		b[1] = Piece{2, 1}
		if len(w.legal()) != 4*22 {
			t.Fatal("trapped path cannot restart")
		}
	})
	t.Run("level terraces", func(t *testing.T) {
		w := get(City)
		b := w.board()
		b[0], b[1], b[2], b[6] = Piece{4, 1}, Piece{4, 1}, Piece{2, 1}, Piece{3, 2}
		w.Table.Market[1] = Piece{1, 2}
		for _, m := range w.legal() {
			if m.Source == 1 && (m.Cell == 0 && m.Rotation == 1 || m.Cell%5 == 4 && m.Rotation == 0) {
				t.Fatal("uneven or wrapped district")
			}
		}
		m := Move{Cell: 0, Source: 1, Cells: []int{0, 1}, Color: 1}
		m.Points = w.points(b, m)
		w.apply(m)
		if m.Points != 8 || b[0] != (Piece{1, 2}) || b[1] != b[0] {
			t.Fatal("bad stepped neighborhood")
		}
	})
	t.Run("lantern visibility", func(t *testing.T) {
		w := get(Lights)
		b := w.board()
		b[3], b[12] = Piece{1, 1}, Piece{1, 1}
		if w.points(b, Move{Cell: 0, Color: 1}) != 9 {
			t.Fatal("perpendicular light")
		}
		b[1] = Piece{2, 1}
		if w.points(b, Move{Cell: 0, Color: 1}) != 3 {
			t.Fatal("blocked beam")
		}
	})
	t.Run("habitats and wildlife", func(t *testing.T) {
		w := get(Wild)
		b := w.board()
		b[1], b[5], b[7], b[11] = Piece{1, hare}, Piece{1, hare}, Piece{2, bear}, Piece{3, bear}
		for animal, want := range map[int]int{salmon: 7, bear: 3, hare: 9, eagle: 7} {
			w.Table.Market[0] = Piece{1, animal}
			if got := w.points(b, Move{Cell: 6, Color: 1}); got != want {
				t.Fatalf("animal %d got %d", animal, got)
			}
		}
	})
}
