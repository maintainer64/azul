package bot

import (
	"context"
	"fmt"
	"os"
	"strconv"
	"testing"

	"github.com/maintainer64/azul/internal/game"
)

func arenaSetting(t *testing.T, env string, fallback int) int {
	t.Helper()
	raw := os.Getenv(env)
	if raw == "" {
		return fallback
	}
	n, err := strconv.Atoi(raw)
	if err != nil || n < 1 {
		t.Fatalf("%s must be positive", env)
	}
	return n
}

func TestBotArena(t *testing.T) {
	seeds := arenaSetting(t, "AZUL_ARENA_SEEDS", 2)
	start := arenaSetting(t, "AZUL_ARENA_SEED_START", 1)
	groups := [][]Level{{Easy, Normal}, {Easy, Hard}, {Normal, Hard}, {Easy, Normal, Hard}, {Easy, Normal, Hard, Normal}}
	for _, rules := range []game.Ruleset{game.Classic, game.Gray} {
		for _, levels := range groups {
			t.Run(fmt.Sprintf("%s/%v", rules, levels), func(t *testing.T) {
				wins := map[Level]float64{}
				for seed := start; seed < start+seeds; seed++ {
					for swap := range len(levels) {
						state, _ := game.New(len(levels), rules, uint64(seed))
						levelAt := func(seat int) Level { return levels[(seat+swap)%len(levels)] }
						for move := 0; state.Phase != game.Finished; move++ {
							if move >= 1500 {
								t.Fatalf("game did not finish for seed %d", seed)
							}
							level := levelAt(state.Current)
							action := Choose(context.Background(), state, level, uint64(seed*2000+move), 100)
							if err := state.Apply(action); err != nil {
								t.Fatalf("%s: %v", level, err)
							}
						}
						for _, seat := range state.Winners {
							wins[levelAt(seat)] += 1 / float64(len(state.Winners))
						}
					}
				}
				t.Logf("games=%d easy=%.2f normal=%.2f hard=%.2f", seeds*len(levels), wins[Easy], wins[Normal], wins[Hard])
				if seeds >= 24 && len(levels) == 2 && levels[0] == Normal && levels[1] == Hard && wins[Hard] < .60*float64(seeds*len(levels)) {
					t.Fatal("Hard won fewer than 60% of head-to-head matches against Normal")
				}
			})
		}
	}
}
