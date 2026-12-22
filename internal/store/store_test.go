package store

import (
	"errors"
	"os"
	"testing"
	"time"
)

var now = time.Date(2026, 12, 22, 12, 0, 0, 0, time.UTC)

func ms(t time.Time) int64 { return t.UnixMilli() }

func TestMergeKeepsWorkFromBothSides(t *testing.T) {
	a := Progress{
		Rules:     map[string]RuleState{"t:r1": {Box: 3, Updated: 200}, "t:r2": {Box: 1, Updated: 100}},
		Exercises: map[string]ExerciseState{"e1": {Seen: 4, LastSeen: 200}},
		Days:      map[string]map[string]int{"2026-12-22": {"phone": 6}},
	}
	b := Progress{
		Rules:     map[string]RuleState{"t:r1": {Box: 1, Updated: 150}, "t:r2": {Box: 2, Updated: 300}, "t:r3": {Box: 1, Updated: 50}},
		Exercises: map[string]ExerciseState{"e1": {Seen: 2, LastSeen: 300}},
		Days:      map[string]map[string]int{"2026-12-22": {"phone": 5, "desktop": 4}},
	}
	m := Merge(a, b)
	if m.Rules["t:r1"].Box != 3 || m.Rules["t:r2"].Box != 2 || m.Rules["t:r3"].Box != 1 {
		t.Errorf("rules not merged by recency: %+v", m.Rules)
	}
	if e := m.Exercises["e1"]; e.Seen != 4 || e.LastSeen != 300 {
		t.Errorf("exercise merge: %+v", e)
	}
	if d := m.Days["2026-12-22"]; d["phone"] != 6 || d["desktop"] != 4 {
		t.Errorf("day merge: %+v", d)
	}
	if again := Merge(m, b); again.Rules["t:r2"] != m.Rules["t:r2"] || again.Days["2026-12-22"]["phone"] != 6 {
		t.Error("merge is not idempotent")
	}
}

func TestMergeResetDropsOlderState(t *testing.T) {
	server := Progress{
		Rules:     map[string]RuleState{"t:old": {Box: 5, Updated: 100}},
		Exercises: map[string]ExerciseState{"e": {Seen: 3, LastSeen: 100}},
		Days:      map[string]map[string]int{"2026-12-21": {"d": 12}},
	}
	client := Progress{ResetAt: 500, Rules: map[string]RuleState{"t:new": {Box: 1, Updated: 600}}}
	m := Merge(server, client)
	if _, ok := m.Rules["t:old"]; ok {
		t.Error("rule older than reset survived")
	}
	if _, ok := m.Exercises["e"]; ok {
		t.Error("exercise older than reset survived")
	}
	if m.Rules["t:new"].Box != 1 || m.Days["2026-12-21"]["d"] != 12 {
		t.Errorf("unexpected merge result %+v", m)
	}
}

func TestValidate(t *testing.T) {
	bad := []Progress{
		{Rules: map[string]RuleState{"x": {Box: 9}}},
		{Rules: map[string]RuleState{"x": {Updated: ms(now.Add(48 * time.Hour))}}},
		{Days: map[string]map[string]int{"yesterday": {"d": 1}}},
		{Days: map[string]map[string]int{"2026-12-22": {"d": -1}}},
		{ResetAt: -1},
	}
	for i, p := range bad {
		if p.Validate(now) == nil {
			t.Errorf("case %d: expected error", i)
		}
	}
	if err := (Progress{}).Validate(now); err != nil {
		t.Errorf("empty progress rejected: %v", err)
	}
}

func TestCleanName(t *testing.T) {
	if n, err := CleanName("  Jonas   M. "); err != nil || n != "Jonas M." {
		t.Errorf("got %q, %v", n, err)
	}
	for _, in := range []string{"", "   ", "a\x00b", "12345678901234567890123456789012345678901"} {
		if _, err := CleanName(in); !errors.Is(err, ErrInvalidName) {
			t.Errorf("CleanName(%q) should fail", in)
		}
	}
}

func TestStoreSync(t *testing.T) {
	dir := t.TempDir()
	s, err := New(dir, 2)
	if err != nil {
		t.Fatal(err)
	}
	phone := Progress{Days: map[string]map[string]int{"2026-12-22": {"phone": 6}}}
	if _, err := s.Sync("Jonas", phone, now); err != nil {
		t.Fatal(err)
	}
	desktop := Progress{Days: map[string]map[string]int{"2026-12-22": {"desktop": 4}}}
	u, err := s.Sync(" jonas ", desktop, now)
	if err != nil {
		t.Fatal(err)
	}
	if u.Name != "Jonas" || u.Progress.Days["2026-12-22"]["phone"] != 6 || u.Progress.Days["2026-12-22"]["desktop"] != 4 {
		t.Errorf("same user not merged across name spellings: %+v", u)
	}
	if _, err := s.Sync("Alice", Progress{}, now); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Sync("Bob", Progress{}, now); !errors.Is(err, ErrTooManyUsers) {
		t.Errorf("expected ErrTooManyUsers, got %v", err)
	}
	if _, err := s.Sync("Alice", Progress{Rules: map[string]RuleState{"x": {Box: 99}}}, now); !errors.Is(err, ErrInvalidProgress) {
		t.Errorf("expected ErrInvalidProgress, got %v", err)
	}
	entries, _ := os.ReadDir(dir)
	if len(entries) != 2 {
		t.Errorf("expected 2 user files and no temp files, got %d", len(entries))
	}
}
