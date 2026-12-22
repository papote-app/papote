package vocab

import (
	"strings"
	"testing"
)

func TestNormalize(t *testing.T) {
	cases := []struct{ in, fr, gender string }{
		{"le amiante", "l'amiante", "m"},
		{"la autodérision", "l'autodérision", "f"},
		{"la échelle", "l'échelle", "f"},
		{"le haut-parleur", "le haut-parleur", "m"},
		{"la moitié", "la moitié", "f"},
		{"le/la juge", "le/la juge", "mf"},
		{"les aveux", "les aveux", "pl"},
		{"une dizaine", "une dizaine", "f"},
		{"L'approbation", "l'approbation", ""},
		{"lever", "lever", ""},
		{"la", "la", ""},
	}
	for _, c := range cases {
		fr, g := Normalize(c.in)
		if fr != c.fr || g != c.gender {
			t.Errorf("Normalize(%q) = %q, %q; want %q, %q", c.in, fr, g, c.fr, c.gender)
		}
	}
}

func TestParse(t *testing.T) {
	csv := "\uFEFFfront,back,hint,publishedAt\n" +
		"\"le escalier\",\"the stairs\",\"\",\"2026-12-18T18:13:07.866Z\"\n" +
		"\"rassurer\",\"beruhigen\",\"Il  m’a rassuré.\",\"2026-12-15T19:56:01.304Z\"\n" +
		"\"Rassurer\",\"dup\",\"\",\"\"\n" +
		"\"\",\"empty\",\"\",\"\"\n"
	words, dupes, err := Parse(strings.NewReader(csv), DefaultColumns())
	if err != nil {
		t.Fatal(err)
	}
	if dupes != 1 || len(words) != 2 {
		t.Fatalf("got %d words, %d dupes: %+v", len(words), dupes, words)
	}
	if w := words[0]; w.FR != "l'escalier" || w.Gender != "m" || w.Added != "2026-12-18" {
		t.Errorf("unexpected first word %+v", w)
	}
	if w := words[1]; w.Example != "Il m'a rassuré." || w.Meaning != "beruhigen" {
		t.Errorf("unexpected second word %+v", w)
	}
}

func TestParseMissingColumns(t *testing.T) {
	if _, _, err := Parse(strings.NewReader("a,b\nx,y\n"), DefaultColumns()); err == nil {
		t.Fatal("expected error for missing columns")
	}
}
