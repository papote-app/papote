package vocab

import (
	"bytes"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"golang.org/x/text/collate"
	"golang.org/x/text/language"
	"golang.org/x/text/unicode/norm"
)

type Word struct {
	FR      string `json:"fr"`
	Gender  string `json:"gender,omitempty"`
	Meaning string `json:"meaning"`
	Example string `json:"example,omitempty"`
	Added   string `json:"added,omitempty"`
}

type List struct {
	Words []Word `json:"words"`
}

type Columns struct {
	FR, Meaning, Example, Added string
}

func DefaultColumns() Columns {
	return Columns{FR: "front", Meaning: "back", Example: "hint", Added: "publishedAt"}
}

type Stats struct {
	Total, New, Removed, Duplicates int
	NewWords                        []string
}

func Clean(s string) string {
	s = norm.NFC.String(s)
	s = strings.NewReplacer("’", "'", "‘", "'").Replace(s)
	return strings.Join(strings.Fields(s), " ")
}

func Key(fr string) string {
	return strings.ToLower(fr)
}

const elidingVowels = "aeiouàâäéèêëîïôöùûüœæ"

// Normalize extracts the grammatical gender from a leading article and applies
// elision to "le/la + vowel", which the source app uses to record the gender of
// words that are normally written with l'. Words starting with h are left alone
// because of h aspiré.
func Normalize(fr string) (string, string) {
	lower := strings.ToLower(fr)
	switch {
	case strings.HasPrefix(lower, "le/la "):
		return fr, "mf"
	case strings.HasPrefix(lower, "les "):
		return fr, "pl"
	case strings.HasPrefix(lower, "une "):
		return fr, "f"
	case strings.HasPrefix(lower, "un "):
		return fr, "m"
	case strings.HasPrefix(lower, "le "), strings.HasPrefix(lower, "la "):
		gender := "m"
		if lower[1] == 'a' {
			gender = "f"
		}
		rest := fr[3:]
		if r := []rune(strings.ToLower(rest)); len(r) > 0 && strings.ContainsRune(elidingVowels, r[0]) {
			return "l'" + rest, gender
		}
		return fr, gender
	case strings.HasPrefix(fr, "L'"):
		return "l'" + fr[2:], ""
	}
	return fr, ""
}

func Parse(r io.Reader, cols Columns) ([]Word, int, error) {
	cr := csv.NewReader(r)
	cr.FieldsPerRecord = -1
	header, err := cr.Read()
	if err != nil {
		return nil, 0, fmt.Errorf("kopfzeile lesen: %w", err)
	}
	idx := map[string]int{}
	for i, h := range header {
		idx[strings.ToLower(strings.TrimSpace(strings.TrimPrefix(h, "\uFEFF")))] = i
	}
	col := func(name string) int {
		if i, ok := idx[strings.ToLower(name)]; ok {
			return i
		}
		return -1
	}
	iFR, iMeaning, iExample, iAdded := col(cols.FR), col(cols.Meaning), col(cols.Example), col(cols.Added)
	if iFR < 0 || iMeaning < 0 {
		return nil, 0, fmt.Errorf("spalten %q und %q werden benötigt, gefunden: %v", cols.FR, cols.Meaning, header)
	}
	get := func(rec []string, i int) string {
		if i < 0 || i >= len(rec) {
			return ""
		}
		return Clean(rec[i])
	}

	var words []Word
	seen := map[string]bool{}
	dupes := 0
	for {
		rec, err := cr.Read()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, 0, err
		}
		fr, gender := Normalize(get(rec, iFR))
		if fr == "" {
			continue
		}
		if seen[Key(fr)] {
			dupes++
			continue
		}
		seen[Key(fr)] = true
		added := get(rec, iAdded)
		if len(added) > 10 {
			added = added[:10]
		}
		words = append(words, Word{FR: fr, Gender: gender, Meaning: get(rec, iMeaning), Example: get(rec, iExample), Added: added})
	}
	col8 := collate.New(language.French, collate.IgnoreCase)
	slices.SortFunc(words, func(a, b Word) int { return col8.CompareString(a.FR, b.FR) })
	return words, dupes, nil
}

func Load(path string) (List, error) {
	var l List
	data, err := os.ReadFile(path)
	if err != nil {
		return l, err
	}
	return l, json.Unmarshal(data, &l)
}

func Import(src, out string, cols Columns, dryRun bool) (Stats, error) {
	f, err := os.Open(src)
	if err != nil {
		return Stats{}, err
	}
	defer f.Close()
	words, dupes, err := Parse(f, cols)
	if err != nil {
		return Stats{}, err
	}

	old := map[string]bool{}
	if prev, err := Load(out); err == nil {
		for _, w := range prev.Words {
			old[Key(w.FR)] = true
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return Stats{}, fmt.Errorf("bestehende liste %s: %w", out, err)
	}

	st := Stats{Total: len(words), Duplicates: dupes}
	for _, w := range words {
		if !old[Key(w.FR)] {
			st.New++
			st.NewWords = append(st.NewWords, w.FR)
		}
		delete(old, Key(w.FR))
	}
	st.Removed = len(old)
	if dryRun {
		return st, nil
	}

	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	enc.SetIndent("", "  ")
	if err := enc.Encode(List{Words: words}); err != nil {
		return st, err
	}
	if err := os.MkdirAll(filepath.Dir(out), 0o755); err != nil {
		return st, err
	}
	return st, os.WriteFile(out, buf.Bytes(), 0o644)
}
