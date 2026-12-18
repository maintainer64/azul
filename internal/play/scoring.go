package play

import "slices"

// points computes the immediate, public score preview. Only duel scores can
// change on another player's turn, so both are recalculated after each move.
func (w *Workshop) points(b *Board, m Move) int {
	c, color, n := m.Cell, m.Color, w.Spec.Size
	x, y := c%n, c/n
	score := 1
	switch w.Spec.ID {
	case Duel:
		next := *b
		next[c] = Piece{color, w.Current + 1}
		return duelScore(&next, w.Current+1) - w.Scores[w.Current]
	case Garden:
		flower := y/2*2 + x/2
		if color == flower+1 {
			score += 2
		}
		start := y/2*8 + x/2*2
		palette := 1 << color
		for _, d := range []int{0, 1, 4, 5} {
			palette |= (1 << b[start+d].Color) & 30
		}
		if palette == 30 {
			score += 7
		}
	case China:
		if x == 2 {
			score++
		} else if b[y*n+4-x].Color == color {
			score += 5
		}
		if b[(4-y)*n+x].Color == color {
			score += 2
		}
	case North:
		if x > 0 && b[c-1].Color%2 != color%2 {
			score += 2
		}
		if y > 0 && b[c-n].Color == color {
			score += 3
		}
		if y < n-1 && b[c+n].Color == color {
			score += 3
		}
	case Quilt:
		next := *b
		for _, k := range m.Cells {
			next[k] = Piece{Color: color}
		}
		return len(m.Cells) + seams(&next) - seams(b)
	case Cats:
		for _, k := range neighbors(c, n) {
			if b[k].Color == color {
				score += 2
			}
			if b[k].Color == 5 {
				matches := 0
				for _, other := range neighbors(k, n) {
					if b[other].Color == color {
						matches++
					}
				}
				if matches == 2 {
					score += 8
				}
			}
		}
	case Valley:
		if b[c].Color != 0 {
			var seen [5]bool
			score += 2
			for _, k := range neighbors(c, n) {
				terrain := b[k].Color
				if terrain != 0 && terrain != color && !seen[terrain] {
					score += 2
					seen[terrain] = true
				}
			}
		} else {
			for _, k := range neighbors(c, n) {
				if b[k].Color == color {
					score++
				}
			}
		}
	case Glass:
		if color == (x+y)%4+1 {
			score += 2
		}
		face := w.Table.Market[m.Source].Value
		for _, k := range neighbors(c, n) {
			if b[k].Value+face == 7 {
				score += 3
			}
		}
	case Stones:
		for _, k := range orbit(c, n) {
			if b[k].Color == color {
				score += 2
			}
		}
		if score == 7 {
			score += 4
		}
	case Coral:
		height := b[c].Value + 1
		score = height
		for _, k := range neighbors(c, n) {
			if b[k] == (Piece{color, height}) {
				score += 2
			}
		}
	case Moon:
		for i, tile := range b[:n*n] {
			if tile.Color == 0 {
				continue
			}
			if tile.Value == w.Round-1 && color == tile.Color%4+1 {
				score += 3
			}
			dx, dy := i%n-x, i/n-y
			if tile.Color == color && dx*dx+dy*dy == 2 {
				score += 2
			}
		}
	case City:
		districts := len(m.Cells)
		var seen [5]bool
		for _, cell := range m.Cells {
			for _, k := range neighbors(cell, n) {
				d := b[k].Color
				if d != 0 && d != color && !seen[d] && !slices.Contains(m.Cells, k) {
					districts++
					seen[d] = true
				}
			}
		}
		score = districts * (b[c].Value + 1)
	case Lights:
		var horizontal, vertical bool
		for _, d := range []offset{{1, 0}, {-1, 0}, {0, 1}, {0, -1}} {
			for i, j := x+d.x, y+d.y; i >= 0 && i < n && j >= 0 && j < n; i, j = i+d.x, j+d.y {
				if light := b[j*n+i].Color; light != 0 {
					if light == color {
						score += 2
						horizontal = horizontal || d.x != 0
						vertical = vertical || d.y != 0
					}
					break
				}
			}
		}
		if horizontal && vertical {
			score += 4
		}
	case Wild:
		animal := w.Table.Market[m.Source].Value
		var adjacent [5]bool
		alone := true
		for _, k := range neighbors(c, n) {
			terrain := b[k].Color
			if terrain == 0 {
				continue
			}
			if terrain == color {
				score++
			}
			switch animal {
			case salmon:
				if terrain == 1 {
					score += 2
				}
			case bear:
				alone = alone && b[k].Value != bear
			case hare:
				if b[k].Value == hare {
					score += 3
				}
			case eagle:
				if terrain != color && !adjacent[terrain] {
					score += 2
				}
			}
			adjacent[terrain] = true
		}
		if animal == bear && alone {
			score += 4
		}
	}
	return score
}

const (
	salmon = iota + 1
	bear
	hare
	eagle
)

// Three partners of a stone under successive quarter turns.
func orbit(c, n int) [3]int {
	x, y := c%n, c/n
	return [3]int{x*n + n - 1 - y, n*n - 1 - c, (n-1-y)*n + x}
}

func duelScore(b *Board, owner int) int {
	score := 0
	for i := range 4 {
		row, col := 0, 0
		for j := range 4 {
			c := 4*i + j
			if b[c].Value == owner {
				row++
				score++
				for _, k := range neighbors(c, 4) {
					if b[k].Color == b[c].Color {
						score++
					}
				}
			}
			if b[j*4+i].Value == owner {
				col++
			}
		}
		if row >= 3 {
			score += 4
		}
		if col >= 3 {
			score += 4
		}
	}
	return score
}

func seams(b *Board) int {
	score := 0
	for i := range 6 {
		row, col := true, true
		for j := range 6 {
			c := i*6 + j
			row = row && b[c].Color != 0
			col = col && b[6*j+i].Color != 0
			if i > 0 && j > 0 && b[c].Color != 0 && b[c-1].Color != 0 && b[c-6].Color != 0 && b[c-7].Color != 0 {
				score++
			}
		}
		if row {
			score += 4
		}
		if col {
			score += 4
		}
	}
	return score
}
