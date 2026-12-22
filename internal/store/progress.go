package store

import (
	"errors"
	"fmt"
	"time"
)

type RuleState struct {
	Box                 int    `json:"box"`
	Due                 int64  `json:"due"`
	LastCorrectExercise string `json:"lastCorrectExercise,omitempty"`
	Correct             int    `json:"correct"`
	Wrong               int    `json:"wrong"`
	Updated             int64  `json:"updated"`
}

type ExerciseState struct {
	Seen     int   `json:"seen"`
	LastSeen int64 `json:"lastSeen"`
}

type Progress struct {
	Version   int                       `json:"version"`
	ResetAt   int64                     `json:"resetAt"`
	Rules     map[string]RuleState      `json:"rules"`
	Exercises map[string]ExerciseState  `json:"exercises"`
	Days      map[string]map[string]int `json:"days"`
}

const (
	maxKeyLen  = 100
	maxRules   = 5000
	maxEntries = 50000
	maxDays    = 20000
	maxBox     = 5
)

func (p *Progress) normalize() {
	p.Version = 1
	if p.Rules == nil {
		p.Rules = map[string]RuleState{}
	}
	if p.Exercises == nil {
		p.Exercises = map[string]ExerciseState{}
	}
	if p.Days == nil {
		p.Days = map[string]map[string]int{}
	}
}

func (p Progress) Validate(now time.Time) error {
	future := now.Add(24 * time.Hour).UnixMilli()
	if len(p.Rules) > maxRules || len(p.Exercises) > maxEntries || len(p.Days) > maxDays {
		return errors.New("too many entries")
	}
	if p.ResetAt < 0 || p.ResetAt > future {
		return errors.New("invalid resetAt")
	}
	for k, r := range p.Rules {
		if len(k) > maxKeyLen || len(r.LastCorrectExercise) > maxKeyLen {
			return fmt.Errorf("rule key too long")
		}
		if r.Box < 0 || r.Box > maxBox || r.Correct < 0 || r.Wrong < 0 || r.Updated < 0 || r.Updated > future {
			return fmt.Errorf("invalid rule state %q", k)
		}
	}
	for k, e := range p.Exercises {
		if len(k) > maxKeyLen || e.Seen < 0 || e.LastSeen < 0 || e.LastSeen > future {
			return fmt.Errorf("invalid exercise state %q", k)
		}
	}
	for day, devices := range p.Days {
		if _, err := time.Parse(time.DateOnly, day); err != nil {
			return fmt.Errorf("invalid day %q", day)
		}
		if len(devices) > 100 {
			return errors.New("too many devices")
		}
		for d, n := range devices {
			if len(d) > maxKeyLen || n < 0 {
				return fmt.Errorf("invalid day count %q", day)
			}
		}
	}
	return nil
}

// Merge combines two progress states without losing work done on either side:
// per rule the most recently updated state wins, exercise and per-device day
// counters only ever grow, and a reset hides everything older than it.
func Merge(a, b Progress) Progress {
	a.normalize()
	b.normalize()
	out := Progress{ResetAt: max(a.ResetAt, b.ResetAt)}
	out.normalize()

	for _, src := range []Progress{a, b} {
		for k, r := range src.Rules {
			if cur, ok := out.Rules[k]; !ok || r.Updated > cur.Updated {
				out.Rules[k] = r
			}
		}
		for k, e := range src.Exercises {
			cur := out.Exercises[k]
			out.Exercises[k] = ExerciseState{Seen: max(cur.Seen, e.Seen), LastSeen: max(cur.LastSeen, e.LastSeen)}
		}
		for day, devices := range src.Days {
			if out.Days[day] == nil {
				out.Days[day] = map[string]int{}
			}
			for d, n := range devices {
				out.Days[day][d] = max(out.Days[day][d], n)
			}
		}
	}
	for k, r := range out.Rules {
		if r.Updated < out.ResetAt {
			delete(out.Rules, k)
		}
	}
	for k, e := range out.Exercises {
		if e.LastSeen < out.ResetAt {
			delete(out.Exercises, k)
		}
	}
	return out
}
