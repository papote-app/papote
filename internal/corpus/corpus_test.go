package corpus

import (
	"reflect"
	"strings"
	"testing"
)

func TestTokenize(t *testing.T) {
	got := Tokenize("L’incendie s'est déclaré, « vers minuit » !")
	want := []string{"l'", "incendie", "s'", "est", "déclaré", "vers", "minuit"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %q, want %q", got, want)
	}
}

func TestCount(t *testing.T) {
	text := "1\tfra\tJe vais au travail à vélo.\n2\tfra\tElle va À VÉLO au travail, pas en vélo.\n3\tfra\tLe vélo est cassé.\nkaputt\n"
	c := NewCounter([]string{"à vélo", "en vélo", "au travail à vélo", "vélo", "en voiture"})
	total := map[string]int{}
	if err := c.Count(strings.NewReader(text), 3, total); err != nil {
		t.Fatal(err)
	}
	want := map[string]int{"à vélo": 2, "en vélo": 1, "au travail à vélo": 1, "vélo": 4}
	if !reflect.DeepEqual(total, want) {
		t.Fatalf("got %v, want %v", total, want)
	}
}
