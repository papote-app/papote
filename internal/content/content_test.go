package content

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func write(t *testing.T, path, data string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(data), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestValidateFindsErrors(t *testing.T) {
	root := t.TempDir()
	write(t, filepath.Join(root, "topics/t/topic.json"),
		`{"id":"t","title":"T","description":"D","rules":[{"id":"r","contrast":["gone"],"label":{"fr":"L","de":"L"},"explanation":{"fr":"E","de":""}}]}`)
	write(t, filepath.Join(root, "topics/t/pack-001.json"), `{"topic":"t","exercises":[
		{"id":"a","text":"{0} et {2}","gaps":[{"answers":["x"],"rule":"r"},{"answers":[""],"rule":"nope"}],"translation":"x"},
		{"id":"a","text":"{0}","gaps":[{"answers":["x"],"rule":"r"}],"translation":""}
	]}`)
	write(t, filepath.Join(root, "topics/t/pack-002.json"),
		`{"topic":"t","exercises":[{"id":"b","text":"{0}","gaps":[{"answer":["x"],"rule":"r"}],"translation":"x"}]}`)
	rep, err := Validate(root)
	if err != nil {
		t.Fatal(err)
	}
	all := strings.Join(rep.Errors, "\n")
	for _, want := range []string{"unvollständig", "platzhalter", "answers leer", "unbekannte regel", "id doppelt", "translation fehlt", "unknown field", "contrast"} {
		if !strings.Contains(all, want) {
			t.Errorf("missing error %q in:\n%s", want, all)
		}
	}
}

func TestValidateRealContent(t *testing.T) {
	rep, err := Validate("../../content")
	if err != nil {
		t.Fatal(err)
	}
	if len(rep.Errors) > 0 {
		t.Fatalf("content errors:\n%s", strings.Join(rep.Errors, "\n"))
	}
	if rep.Exercises == 0 {
		t.Fatal("no exercises found")
	}
}

func TestValidateFiltersAndTraps(t *testing.T) {
	root := t.TempDir()
	write(t, filepath.Join(root, "topics/c/topic.json"), `{"id":"c","title":"T","description":"D",
		"filters":[{"id":"tense","label":"Temps","options":[{"id":"present","label":"Présent"}]}],
		"rules":[{"id":"r","label":{"fr":"L","de":"L"},"explanation":{"fr":"E","de":"E"}}]}`)
	write(t, filepath.Join(root, "topics/c/pack-001.json"), `{"topic":"c","exercises":[
		{"id":"a","text":"{0}","gaps":[{"answers":["x"],"rule":"r"}],"translation":"x"},
		{"id":"b","text":"{0}","gaps":[{"answers":["x"],"rule":"r","tags":{"tense":"futur","mood":"x"}}],"translation":"x"},
		{"id":"c","text":"{0}","gaps":[{"answers":["x"],"rule":"r","tags":{"tense":"present"},"traps":[{"answers":["X"],"rule":"nope"}]}],"translation":"x"}
	]}`)
	rep, err := Validate(root)
	if err != nil {
		t.Fatal(err)
	}
	all := strings.Join(rep.Errors, "\n")
	for _, want := range []string{`tag "tense" fehlt`, "keine gültige option", "kein filter des themas", "auch eine richtige antwort", `unbekannte regel "nope"`} {
		if !strings.Contains(all, want) {
			t.Errorf("missing error %q in:\n%s", want, all)
		}
	}
}

func TestValidateTranslations(t *testing.T) {
	root := t.TempDir()
	write(t, filepath.Join(root, "topics/t/topic.json"),
		`{"id":"t","title":"T","description":"D","rules":[{"id":"r","label":{"fr":"L","de":"L"},"explanation":{"fr":"E","de":"E"}}]}`)
	write(t, filepath.Join(root, "translations/pack-001.json"), `{"exercises":[
		{"id":"a","source":"x","solutions":["je {0}"],"verbs":[[{"lemma":"l","tense":"present","person":1}]],"rules":{"je":"t:r"}},
		{"id":"a","source":"","solutions":["je {1}"],"verbs":[],"rules":{"je":"t:nope"}}
	]}`)
	rep, err := Validate(root)
	if err != nil {
		t.Fatal(err)
	}
	all := strings.Join(rep.Errors, "\n")
	for _, want := range []string{"id fehlt oder doppelt", "source oder solutions leer", "verb {1} fehlt", "unbekannte regel"} {
		if !strings.Contains(all, want) {
			t.Errorf("missing error %q in:\n%s", want, all)
		}
	}
	if len(rep.Errors) != 4 {
		t.Errorf("unexpected errors:\n%s", all)
	}
}
