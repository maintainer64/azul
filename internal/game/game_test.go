package game

import (
	"encoding/json"
	"math/rand/v2"
	"os"
	"testing"
)

func TestScoringGoldens(t *testing.T) {
	file, err := os.ReadFile("../../testdata/goldens/scoring.json")
	if err != nil {
		t.Fatal(err)
	}
	var fixtures []struct {
		Board
		Name  string
		Start int
	}
	if err = json.Unmarshal(file, &fixtures); err != nil {
		t.Fatal(err)
	}
	for _, fixture := range fixtures {
		t.Run(fixture.Name, func(t *testing.T) {
			s, _ := New(2, Classic, 1)
			board := fixture.Board
			board.Score = fixture.Start
			s.Boards[0] = board
			s.Phase, s.Starter, s.Current = Wall, 0, 0
			s.advanceWall()
			if got := s.Boards[0].Score; got != fixture.Score {
				t.Fatalf("score %d, want %d", got, fixture.Score)
			}
		})
	}
}

func TestGrayWall(t *testing.T) {
	s, _ := New(2, Gray, 17)
	s.Current, s.Starter, s.Phase = 0, 0, Wall
	b := &s.Boards[0]
	b.Pattern, b.Count = [5]uint8{1, 0, 2, 0, 0}, [5]uint8{1, 0, 3, 0, 0}
	b.Wall[1][0] = 1
	b.Wall[2] = [5]uint8{3, 0, 4, 0, 5}
	b.Wall[3][1], b.Wall[4][3] = 2, 2
	legal := s.Legal()
	if len(legal) != 4 || legal[0].Col != 1 {
		t.Fatalf("expected first row except column zero, got %v", legal)
	}
	if err := s.Apply(legal[0]); err != nil {
		t.Fatal(err)
	}
	if s.Phase != Draft || s.Boards[0].Count[2] != 0 || s.Boards[0].Wall[0][1] != 1 {
		t.Fatalf("blocked row was not cleared or phase did not advance: %+v", s.Boards[0])
	}
}

func TestFinalBonusesAndSharedWinner(t *testing.T) {
	s, _ := New(2, Classic, 11)
	for i := range 2 {
		b := &s.Boards[i]
		b.Wall[0] = [5]uint8{1, 2, 3, 4, 5}
		for row := 1; row < 5; row++ {
			b.Wall[row][0] = uint8(6 - row)
		}
	}
	s.endRound()
	if s.Phase != Finished || len(s.Winners) != 2 || s.Boards[0].Score != 9 {
		t.Fatalf("wrong final result: %+v", s)
	}
}

func TestTileConservation(t *testing.T) {
	for _, rules := range []Ruleset{Classic, Gray} {
		for players := 2; players <= 4; players++ {
			for seed := uint64(1); seed <= 8; seed++ {
				s, _ := New(players, rules, seed)
				rng := rand.New(rand.NewPCG(seed, 33))
				for step := 0; step < 1500; step++ {
					if got := inventory(s); got != [5]int{20, 20, 20, 20, 20} {
						t.Fatalf("lost tiles: %s, %d players, seed %d, move %d: %v", rules, players, seed, step, got)
					}
					if s.Phase == Finished {
						break
					}
					legal := s.Legal()
					if len(legal) == 0 || step == 1499 {
						t.Fatalf("game did not finish: %s %d %d", rules, players, seed)
					}
					if err := s.Apply(legal[rng.IntN(len(legal))]); err != nil {
						t.Fatal(err)
					}
				}
			}
		}
	}
}

func inventory(s State) [5]int {
	var result [5]int
	for i := range result {
		result[i] = int(s.Bag[i]) + int(s.Discard[i]) + int(s.Middle[i])
		for _, f := range s.Factories {
			result[i] += int(f[i])
		}
	}
	for _, b := range s.Boards {
		for r, row := range b.Wall {
			for _, tile := range row {
				if tile > 0 {
					result[tile-1]++
				}
			}
			if b.Count[r] > 0 {
				result[b.Pattern[r]-1] += int(b.Count[r])
			}
		}
		for _, tile := range b.Floor {
			if tile > 0 && tile != Marker {
				result[tile-1]++
			}
		}
	}
	return result
}

func BenchmarkApply(b *testing.B) {
	state, _ := New(4, Classic, 22)
	action := state.Legal()[0]
	b.ReportAllocs()
	for range b.N {
		position := state
		if err := position.Apply(action); err != nil {
			b.Fatal(err)
		}
	}
}
