package play

import (
	"context"
	"math/rand/v2"
	"slices"

	"github.com/maintainer64/azul/internal/bot"
)

// potential counts opportunities left for the next turn, without revealing
// the random generator used by the live market.
func (w *Workshop) potential(m Move) int {
	if m.Cell < 0 {
		return 0
	}
	b, c, n := w.board(), m.Cell, w.Spec.Size
	x, y := c%n, c/n
	switch w.Spec.ID {
	case Duel:
		total := 0
		for i := range n {
			if b[y*n+i].Value == w.Current+1 {
				total++
			}
			if b[n*i+x].Value == w.Current+1 {
				total++
			}
		}
		return total
	case Garden:
		start := y/2*8 + x/2*2
		for _, d := range []int{0, 1, 4, 5} {
			if b[start+d].Color == m.Color {
				return -4
			}
		}
		return 2
	case China:
		if x != 2 && b[y*n+4-x].Color == 0 {
			return 2
		}
	case North:
		if y > 0 && b[c-n].Color == 0 || y < n-1 && b[c+n].Color == 0 {
			return 1
		}
	case Quilt:
		contact := 0
		for _, cell := range m.Cells {
			contact += 4 - len(neighbors(cell, n))
			for _, k := range neighbors(cell, n) {
				if b[k].Color != 0 {
					contact++
				}
			}
		}
		return contact
	case Cats:
		for _, k := range neighbors(c, n) {
			if b[k].Color == 5 {
				return 3
			}
		}
	case Valley:
		if b[c].Color != 0 && m.Points < 7 {
			return -5
		}
		if len(neighbors(c, n)) == 4 {
			return 2
		}
	case Glass:
		if m.Color == (x+y)%4+1 {
			return 2
		}
		return 4 - len(neighbors(c, n))
	case Stones:
		partners := 0
		for _, k := range orbit(c, n) {
			if b[k].Color == 0 {
				partners++
			}
			if b[k].Color == m.Color {
				partners += 2
			}
		}
		return partners
	case Moon, Wild, Coral:
		space := 0
		for _, k := range neighbors(c, n) {
			if b[k].Color == 0 {
				space++
			}
			if w.Spec.ID == Coral && b[k].Value == b[c].Value+1 {
				space += 2
			}
		}
		if w.Spec.ID == Moon && space == 0 {
			return -2
		}
		return space
	case City:
		space := 0
		for _, cell := range m.Cells {
			for _, k := range neighbors(cell, n) {
				if b[k].Value == b[c].Value+1 && b[k].Value < 3 {
					space++
				}
			}
		}
		return space
	case Lights:
		return 6 - len(neighbors(c, n))
	}
	return 0
}

func (w Workshop) choose(ctx context.Context, level bot.Level, seed uint64) int {
	rng := rand.New(rand.NewPCG(seed, 31))
	w.Random = rng.Uint64()
	moves := w.legal()
	if level == bot.Easy {
		return rng.IntN(len(moves))
	}
	order := rng.Perm(len(moves))
	scores := make([]int, len(moves))
	for i, m := range moves {
		scores[i] = 3 * m.Points
		if level != bot.Normal {
			scores[i] += w.potential(m)
		}
	}
	slices.SortStableFunc(order, func(a, b int) int { return scores[b] - scores[a] })
	if level != bot.Expert {
		return order[0]
	}

	// Compare short continuations for a shortlist of moves. Use the same
	// sampled future draws for each candidate, distinct from the actual draws.
	best, value := order[0], -1<<30
	for _, i := range order[:min(8, len(order))] {
		next := w
		next.apply(moves[i])
		score := scores[i] * 2
		for len(next.Winners) == 0 {
			if ctx.Err() != nil {
				return best
			}
			replies := next.legal()
			reply := replies[0]
			for _, m := range replies {
				if m.Points > reply.Points {
					reply = m
				}
			}
			if next.Current == w.Current {
				score += reply.Points * 3
				break
			}
			score -= reply.Points * 3 / (w.Players - 1)
			next.apply(reply)
		}
		if score > value {
			best, value = i, score
		}
	}
	return best
}
