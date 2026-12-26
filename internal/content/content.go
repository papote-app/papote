package content

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"

	"papote/internal/vocab"
)

type Localized struct {
	FR string `json:"fr"`
	DE string `json:"de"`
}

func (l Localized) complete() bool {
	return strings.TrimSpace(l.FR) != "" && strings.TrimSpace(l.DE) != ""
}

type Rule struct {
	ID          string    `json:"id"`
	Label       Localized `json:"label"`
	Explanation Localized `json:"explanation"`
	Contrast    []string  `json:"contrast,omitempty"`
}

type FilterOption struct {
	ID       string `json:"id"`
	Label    string `json:"label"`
	GapLabel string `json:"gapLabel,omitempty"`
	GapNote  string `json:"gapNote,omitempty"`
}

type Filter struct {
	ID      string         `json:"id"`
	Label   string         `json:"label"`
	Options []FilterOption `json:"options"`
}

type Topic struct {
	ID          string   `json:"id"`
	Title       string   `json:"title"`
	Description string   `json:"description"`
	Filters     []Filter `json:"filters,omitempty"`
	Rules       []Rule   `json:"rules"`
}

type Trap struct {
	Answers []string `json:"answers"`
	Rule    string   `json:"rule"`
}

type Gap struct {
	Answers []string          `json:"answers"`
	Rule    string            `json:"rule"`
	Hint    string            `json:"hint,omitempty"`
	Tags    map[string]string `json:"tags,omitempty"`
	Traps   []Trap            `json:"traps,omitempty"`
}

type Exercise struct {
	ID          string   `json:"id"`
	Text        string   `json:"text"`
	Gaps        []Gap    `json:"gaps"`
	Translation string   `json:"translation"`
	Vocab       []string `json:"vocab,omitempty"`
}

type Pack struct {
	Topic     string     `json:"topic"`
	Exercises []Exercise `json:"exercises"`
}

type VerbSpec struct {
	Lemma  string   `json:"lemma"`
	Tense  string   `json:"tense"`
	Person int      `json:"person"`
	Agree  []string `json:"agree,omitempty"`
	Insert string   `json:"insert,omitempty"`
}

type Translation struct {
	ID        string            `json:"id"`
	Source    string            `json:"source"`
	Solutions []string          `json:"solutions"`
	Verbs     [][]VerbSpec      `json:"verbs"`
	Rules     map[string]string `json:"rules,omitempty"`
}

type TranslationPack struct {
	Exercises []Translation `json:"exercises"`
}

type Report struct {
	Exercises int
	Errors    []string
	Warnings  []string
}

const MinExercisesPerRule = 4

var placeholder = regexp.MustCompile(`\{(\d+)\}`)

func decodeStrict(path string, v any) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	return dec.Decode(v)
}

func blank(answers []string) bool {
	return len(answers) == 0 || slices.ContainsFunc(answers, func(a string) bool { return strings.TrimSpace(a) == "" })
}

func Validate(root string) (Report, error) {
	var rep Report
	errf := func(where, format string, a ...any) {
		rep.Errors = append(rep.Errors, where+": "+fmt.Sprintf(format, a...))
	}
	warnf := func(format string, a ...any) { rep.Warnings = append(rep.Warnings, fmt.Sprintf(format, a...)) }

	known := map[string]bool{}
	vocabFile := filepath.Join(root, "vocab", "vocab.json")
	if l, err := vocab.Load(vocabFile); err == nil {
		for i, w := range l.Words {
			if w.FR == "" {
				errf(vocabFile, "eintrag %d ohne fr", i)
			}
			known[vocab.Key(w.FR)] = true
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		errf(vocabFile, "%v", err)
	}

	topicsDir := filepath.Join(root, "topics")
	entries, err := os.ReadDir(topicsDir)
	if err != nil {
		return rep, err
	}
	exerciseIDs := map[string]bool{}
	ruleKeys := map[string]bool{}
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		base := filepath.Join(topicsDir, e.Name())
		topicFile := filepath.Join(base, "topic.json")
		var topic Topic
		if err := decodeStrict(topicFile, &topic); err != nil {
			errf(topicFile, "%v", err)
			continue
		}
		if topic.ID != e.Name() {
			errf(topicFile, "id %q muss dem ordnernamen %q entsprechen", topic.ID, e.Name())
		}
		if topic.Title == "" || topic.Description == "" {
			errf(topicFile, "title oder description fehlt")
		}
		filterOptions := map[string]map[string]bool{}
		for _, f := range topic.Filters {
			if f.ID == "" || f.Label == "" || len(f.Options) == 0 {
				errf(topicFile, "filter %q unvollständig", f.ID)
			}
			if filterOptions[f.ID] != nil {
				errf(topicFile, "filter-id doppelt: %s", f.ID)
			}
			filterOptions[f.ID] = map[string]bool{}
			for _, o := range f.Options {
				if o.ID == "" || o.Label == "" || filterOptions[f.ID][o.ID] {
					errf(topicFile, "filter %s: option leer oder doppelt: %q", f.ID, o.ID)
				}
				filterOptions[f.ID][o.ID] = true
			}
		}
		ruleCount := map[string]int{}
		for _, r := range topic.Rules {
			if r.ID == "" || !r.Label.complete() || !r.Explanation.complete() {
				errf(topicFile, "regel %q unvollständig: id, label und explanation brauchen fr und de", r.ID)
			}
			if _, dup := ruleCount[r.ID]; dup {
				errf(topicFile, "regel-id doppelt: %s", r.ID)
			}
			ruleCount[r.ID] = 0
			ruleKeys[topic.ID+":"+r.ID] = true
		}
		for _, r := range topic.Rules {
			for _, c := range r.Contrast {
				if _, known := ruleCount[c]; !known || c == r.ID {
					errf(topicFile, "regel %s: ungültige contrast-regel %q", r.ID, c)
				}
			}
		}

		packs, _ := filepath.Glob(filepath.Join(base, "pack-*.json"))
		for _, file := range packs {
			var pack Pack
			if err := decodeStrict(file, &pack); err != nil {
				errf(file, "%v", err)
				continue
			}
			if pack.Topic != topic.ID {
				errf(file, "topic %q passt nicht zu %q", pack.Topic, topic.ID)
			}
			for _, ex := range pack.Exercises {
				rep.Exercises++
				where := fmt.Sprintf("%s [%s]", file, ex.ID)
				if ex.ID == "" {
					errf(where, "id fehlt")
				} else if exerciseIDs[ex.ID] {
					errf(where, "id doppelt")
				}
				exerciseIDs[ex.ID] = true
				if strings.TrimSpace(ex.Translation) == "" {
					errf(where, "translation fehlt")
				}
				if len(ex.Gaps) == 0 {
					errf(where, "keine gaps")
					continue
				}
				var found []string
				for _, m := range placeholder.FindAllStringSubmatch(ex.Text, -1) {
					found = append(found, m[1])
				}
				sort.Strings(found)
				var want []string
				for i := range ex.Gaps {
					want = append(want, fmt.Sprint(i))
				}
				sort.Strings(want)
				if !slices.Equal(found, want) {
					errf(where, "platzhalter %v passen nicht zu %d gaps", found, len(ex.Gaps))
				}
				for i, g := range ex.Gaps {
					if blank(g.Answers) {
						errf(where, "gap %d: answers leer", i)
					}
					if _, ok := ruleCount[g.Rule]; !ok {
						errf(where, "gap %d: unbekannte regel %q", i, g.Rule)
					} else {
						ruleCount[g.Rule]++
					}
					for fid, opts := range filterOptions {
						v, ok := g.Tags[fid]
						if !ok {
							errf(where, "gap %d: tag %q fehlt", i, fid)
						} else if !opts[v] {
							errf(where, "gap %d: tag %s=%q ist keine gültige option", i, fid, v)
						}
					}
					for k := range g.Tags {
						if filterOptions[k] == nil {
							errf(where, "gap %d: tag %q ist kein filter des themas", i, k)
						}
					}
					correct := map[string]bool{}
					for _, a := range g.Answers {
						correct[strings.ToLower(strings.TrimSpace(a))] = true
					}
					for j, t := range g.Traps {
						if blank(t.Answers) {
							errf(where, "gap %d trap %d: answers leer", i, j)
						}
						for _, a := range t.Answers {
							if correct[strings.ToLower(strings.TrimSpace(a))] {
								errf(where, "gap %d trap %d: %q ist auch eine richtige antwort", i, j, a)
							}
						}
						if _, ok := ruleCount[t.Rule]; !ok {
							errf(where, "gap %d trap %d: unbekannte regel %q", i, j, t.Rule)
						} else {
							ruleCount[t.Rule]++
						}
					}
				}
				for _, v := range ex.Vocab {
					if len(known) > 0 && !known[vocab.Key(v)] {
						warnf("%s: vokabel %q steht nicht in der vokabelliste", where, v)
					}
				}
			}
		}
		for _, r := range topic.Rules {
			if n := ruleCount[r.ID]; n < MinExercisesPerRule {
				warnf("regel %s:%s hat nur %d übungen (mindestens %d empfohlen)", topic.ID, r.ID, n, MinExercisesPerRule)
			}
		}
	}

	// Only the shape is checked here; tests/translate.test.ts expands and grades every solution.
	translationPacks, _ := filepath.Glob(filepath.Join(root, "translations", "pack-*.json"))
	for _, file := range translationPacks {
		var pack TranslationPack
		if err := decodeStrict(file, &pack); err != nil {
			errf(file, "%v", err)
			continue
		}
		for _, tr := range pack.Exercises {
			rep.Exercises++
			where := fmt.Sprintf("%s [%s]", file, tr.ID)
			if tr.ID == "" || exerciseIDs[tr.ID] {
				errf(where, "id fehlt oder doppelt")
			}
			exerciseIDs[tr.ID] = true
			if strings.TrimSpace(tr.Source) == "" || blank(tr.Solutions) {
				errf(where, "source oder solutions leer")
			}
			for _, s := range tr.Solutions {
				for _, m := range placeholder.FindAllStringSubmatch(s, -1) {
					if i, err := strconv.Atoi(m[1]); err != nil || i >= len(tr.Verbs) || len(tr.Verbs[i]) == 0 {
						errf(where, "verb {%s} fehlt", m[1])
					}
				}
			}
			for _, r := range tr.Rules {
				if !ruleKeys[r] {
					errf(where, "unbekannte regel %q", r)
				}
			}
		}
	}
	return rep, nil
}
