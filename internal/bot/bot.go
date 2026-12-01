package bot

import (
	"context"
	"math"
	"math/rand/v2"
	"slices"

	"github.com/maintainer64/azul/internal/game"
)

type Level string

const (
	Human  Level = "human"
	Easy   Level = "easy"
	Normal Level = "normal"
	Hard   Level = "hard"
	Expert Level = "expert"
)

func (l Level) Valid() bool {
	return l == Human || l == Easy || l == Normal || l == Hard || l == Expert
}

func Choose(ctx context.Context, state game.State, level Level, seed uint64, simulations int) game.Action {
	rng := rand.New(rand.NewPCG(seed, 1))
	// Use an independent future draw sequence for all hypothetical positions.
	state.Random = rng.Uint64()
	actions := state.Legal()
	if len(actions) == 0 {
		return game.Action{}
	}
	best := greedy(state, actions, rng, level != Easy)
	if (level != Hard && level != Expert) || len(actions) == 1 {
		return best
	}

	root := &node{pending: candidates(state, actions, rng, 6)}
	for range simulations {
		if ctx.Err() != nil {
			break
		}
		position, current := state, root
		path := []*node{root}
		for len(current.pending) == 0 && len(current.children) > 0 {
			current = selectChild(current, position.Current)
			_ = position.Apply(current.action)
			path = append(path, current)
		}
		if len(current.pending) > 0 {
			i := rng.IntN(len(current.pending))
			action := current.pending[i]
			current.pending[i] = current.pending[len(current.pending)-1]
			current.pending = current.pending[:len(current.pending)-1]
			_ = position.Apply(action)
			child := &node{action: action, pending: candidates(position, position.Legal(), rng, 4)}
			current.children = append(current.children, child)
			path = append(path, child)
		}
		for step := 0; step < 36 && position.Phase != game.Finished && ctx.Err() == nil; step++ {
			moves := position.Legal()
			if len(moves) == 0 {
				break
			}
			_ = position.Apply(greedy(position, moves, rng, true))
		}
		for _, visited := range path {
			visited.visits++
			for seat := range position.Players {
				visited.value[seat] += utility(position, seat)
			}
		}
	}
	most := 0
	for _, child := range root.children {
		if child.visits > most {
			best, most = child.action, child.visits
		}
	}
	return best
}

type node struct {
	action   game.Action
	pending  []game.Action
	children []*node
	visits   int
	value    [4]float64
}

func selectChild(parent *node, seat int) *node {
	var best *node
	bestScore := math.Inf(-1)
	for _, child := range parent.children {
		score := child.value[seat]/float64(child.visits) + 0.30*math.Sqrt(math.Log(float64(parent.visits))/float64(child.visits))
		if score > bestScore {
			best, bestScore = child, score
		}
	}
	return best
}

func utility(s game.State, seat int) float64 {
	if s.Phase == game.Finished {
		for _, winner := range s.Winners {
			if winner == seat {
				return 1 / float64(len(s.Winners))
			}
		}
		return 0
	}
	bestRival := math.Inf(-1)
	for i := range s.Players {
		if i != seat {
			bestRival = max(bestRival, outlook(s, i))
		}
	}
	return .5 + .45*math.Tanh((outlook(s, seat)-bestRival)/15)
}

func outlook(s game.State, seat int) float64 {
	b := s.Boards[seat]
	points := float64(b.Score)
	for row, line := range b.Wall {
		for _, tile := range line {
			if tile != 0 {
				points += 1.1
			}
		}
		if b.Count[row] > 0 {
			fill := float64(b.Count[row]) / float64(row+1)
			points += fill * fill * 2
			if s.Rules == game.Classic {
				points += fill * float64(s.WallPoints(seat, row, (int(b.Pattern[row])-1+row)%5))
			}
		}
	}
	for i, tile := range b.Floor {
		if tile == 0 {
			break
		}
		points -= float64([...]int{1, 1, 2, 2, 2, 3, 3}[i]) * .8
	}
	return points
}

func candidates(s game.State, actions []game.Action, rng *rand.Rand, limit int) []game.Action {
	type ranked struct {
		action game.Action
		score  int
	}
	ranks := make([]ranked, 0, len(actions))
	for _, a := range actions {
		ranks = append(ranks, ranked{a, quality(s, a, true)})
	}
	rng.Shuffle(len(ranks), func(i, j int) { ranks[i], ranks[j] = ranks[j], ranks[i] })
	slices.SortStableFunc(ranks, func(a, b ranked) int { return b.score - a.score })
	choices := make([]game.Action, 0, min(len(ranks), limit))
	for i, r := range ranks {
		if i >= limit || r.score < ranks[0].score-7 {
			break
		}
		choices = append(choices, r.action)
	}
	return choices
}

func greedy(s game.State, actions []game.Action, rng *rand.Rand, heuristic bool) game.Action {
	var best game.Action
	bestScore, ties := math.MinInt, 0
	for _, a := range actions {
		score := quality(s, a, heuristic)
		if score > bestScore {
			best, bestScore, ties = a, score, 1
		} else if score == bestScore {
			ties++
			if rng.IntN(ties) == 0 {
				best = a
			}
		}
	}
	return best
}

func quality(s game.State, a game.Action, heuristic bool) int {
	b := s.Boards[s.Current]
	if a.Kind == "wall" {
		score := s.WallPoints(s.Current, a.Row, a.Col) * 4
		if heuristic {
			score += 2 - int(math.Abs(float64(a.Col-2)))
		}
		return score
	}
	tiles := s.Middle
	if a.Source != game.Center {
		tiles = s.Factories[a.Source]
	}
	taken := int(tiles[a.Color-1])
	score := -taken * 5
	if a.Row != game.Floor {
		remaining := a.Row + 1 - int(b.Count[a.Row])
		score = min(remaining, taken)*3 - max(0, taken-remaining)*5
		if taken >= remaining {
			score += 5
			if heuristic && s.Rules == game.Classic {
				score += 3 * s.WallPoints(s.Current, a.Row, (a.Color-1+a.Row)%5)
			}
		}
	}
	if a.Source == game.Center && s.Marker {
		score--
	}
	return score
}
