package play

import (
	"math/rand/v2"
	"slices"
)

type Piece struct {
	Color int `json:"color"`
	Value int `json:"value"` // meaning depends on the game (height, die face, animal, order, etc.)
}
type Board [36]Piece
type Table struct {
	Market [4]Piece `json:"market"`
	Boards [4]Board `json:"boards"`
}
type Workshop struct {
	Spec                           Spec
	Players, Current, Round, Turns int
	Scores                         [4]int
	Random                         uint64
	Winners                        []int
	Table                          Table
}

func newWorkshop(spec Spec, n int, seed uint64) *Workshop {
	w := &Workshop{Spec: spec, Players: n, Round: 1, Random: seed}
	for i := range w.Table.Market {
		w.refill(i)
	}
	if spec.ID == Cats {
		for i := range n {
			for _, cell := range []int{6, 13, 16} {
				w.Table.Boards[i][cell] = Piece{Color: 5}
			}
		}
	}
	if spec.ID == Stones {
		for i := range n {
			w.Table.Boards[i][12] = Piece{Color: 5}
		}
	}
	return w
}

func (w *Workshop) refill(source int) {
	w.Random++
	rng := rand.New(rand.NewPCG(w.Random, 17))
	p := Piece{Color: 1 + rng.IntN(4), Value: 1}
	switch w.Spec.ID {
	case Glass:
		p.Value = 1 + rng.IntN(6)
	case Wild:
		p.Value = 1 + rng.IntN(4)
	case City:
		if source != 0 {
			p.Value = 2
		}
	case Quilt:
		p.Value = 0
		if source != 0 {
			p.Value = 1 + rng.IntN(len(shapes)-1)
		}
	}
	w.Table.Market[source] = p
}

type offset struct{ x, y int }

var shapes = [][]offset{
	{{0, 0}}, {{0, 0}, {1, 0}}, {{0, 0}, {1, 0}, {2, 0}},
	{{0, 0}, {0, 1}, {1, 1}}, {{0, 0}, {0, 1}, {1, 0}, {1, 1}},
	{{0, 0}, {1, 0}, {2, 0}, {1, 1}}, {{0, 0}, {1, 0}, {1, 1}, {2, 1}},
}
var rotations = []int{1, 2, 2, 4, 1, 4, 2}

// Rotate around the first square. That square always remains the touch target.
func footprint(shape, rotation, cell int, b *Board) []int {
	cells := make([]int, 0, 4)
	for _, d := range shapes[shape] {
		for range rotation {
			d.x, d.y = -d.y, d.x
		}
		x, y := cell%6+d.x, cell/6+d.y
		if x < 0 || y < 0 || x >= 6 || y >= 6 || b[y*6+x].Color != 0 {
			return nil
		}
		cells = append(cells, y*6+x)
	}
	return cells
}

func (w *Workshop) board() *Board {
	if w.Spec.ID == Duel {
		return &w.Table.Boards[0]
	}
	return &w.Table.Boards[w.Current]
}

func neighbors(c, n int) []int {
	adjacent := make([]int, 0, 4)
	if c >= n {
		adjacent = append(adjacent, c-n)
	}
	if c < n*(n-1) {
		adjacent = append(adjacent, c+n)
	}
	if c%n != 0 {
		adjacent = append(adjacent, c-1)
	}
	if c%n != n-1 {
		adjacent = append(adjacent, c+1)
	}
	return adjacent
}

func (w *Workshop) fits(b *Board, c int, p Piece) bool {
	n := w.Spec.Size
	at := b[c]
	switch w.Spec.ID {
	case Coral:
		if at.Value == 0 {
			return true
		}
		if at.Value < 3 && at.Color != p.Color {
			for _, k := range neighbors(c, n) {
				if b[k].Value >= at.Value {
					return true
				}
			}
		}
		return false
	case City:
		return at.Value < 3
	case Stones:
		return at.Color == 0 && slices.ContainsFunc(neighbors(c, n), func(k int) bool { return b[k].Color != 0 })
	}
	if at.Color != 0 {
		return w.Spec.ID == Valley && at.Color == p.Color && at.Value == 1
	}
	switch w.Spec.ID {
	case North:
		return c%n == 0 || b[c-1].Color != 0
	case Glass:
		for _, k := range neighbors(c, n) {
			if b[k].Color == p.Color || b[k].Value == p.Value {
				return false
			}
		}
	}
	return true
}

func (w *Workshop) legal() []Move {
	var moves []Move
	b := w.board()
	n := w.Spec.Size
	var path []int
	if w.Spec.ID == Moon && w.Round > 1 {
		// An isolated end allows a fresh start anywhere.
		for i, tile := range b[:n*n] {
			if tile.Value == w.Round-1 {
				for _, k := range neighbors(i, n) {
					if b[k].Color == 0 {
						path = append(path, k)
					}
				}
				break
			}
		}
	}
	for source, p := range w.Table.Market {
		turns := 1
		if w.Spec.ID == Quilt {
			turns = rotations[p.Value]
		} else if w.Spec.ID == City && p.Value == 2 {
			turns = 2
		}
		for turn := range turns {
			for c := range n * n {
				if len(path) > 0 && !slices.Contains(path, c) || !w.fits(b, c, p) {
					continue
				}
				m := Move{Source: source, Cell: c, Rotation: turn, Color: p.Color}
				if w.Spec.ID == Quilt {
					m.Cells = footprint(p.Value, turn, c, b)
					if len(m.Cells) == 0 {
						continue
					}
				} else if w.Spec.ID == City && p.Value == 2 {
					other := c + 1
					if turn == 1 {
						other = c + n
					} else if c%n == n-1 {
						continue
					}
					if other >= n*n || b[other].Value != b[c].Value {
						continue
					}
					m.Cells = []int{c, other}
				} else {
					m.Cells = []int{c}
				}
				m.Points = w.points(b, m)
				moves = append(moves, m)
			}
		}
	}
	// A blocked player can exchange a market piece, using up one turn.
	if len(moves) == 0 {
		for source := range w.Table.Market {
			moves = append(moves, Move{Source: source, Cell: -1})
		}
	}
	return moves
}

func (w *Workshop) apply(m Move) {
	if m.Cell >= 0 {
		b := w.board()
		p := w.Table.Market[m.Source]
		switch w.Spec.ID {
		case Duel:
			p.Value = w.Current + 1
		case Valley, City, Coral:
			p.Value = b[m.Cell].Value + 1
		case Moon:
			p.Value = w.Round
		}
		for _, c := range m.Cells {
			b[c] = p
		}
		w.Scores[w.Current] += m.Points
		if w.Spec.ID == Duel {
			for seat := range w.Players {
				w.Scores[seat] = duelScore(b, seat+1)
			}
		}
	}
	w.refill(m.Source)
	w.Turns++
	if w.Turns == w.Players*w.Spec.Rounds {
		best := slices.Max(w.Scores[:w.Players])
		for i := range w.Players {
			if w.Scores[i] == best {
				w.Winners = append(w.Winners, i)
			}
		}
		return
	}
	w.Current = (w.Current + 1) % w.Players
	w.Round = w.Turns/w.Players + 1
}
