// corpus-count zählt, wie oft Formulierungen in französischen Textsammlungen
// vorkommen. Entwicklerwerkzeug zum Prüfen von Inhalten, nicht Teil der App.
package main

import (
	"bufio"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"papote/internal/corpus"
)

func main() {
	flag.Usage = func() {
		fmt.Fprint(os.Stderr, `corpus-count [optionen] ["formulierung" ...]

Zählt jede Formulierung in den Korpora (Groß-/Kleinschreibung und Satzzeichen
egal). Ohne Argumente wird eine Formulierung pro Zeile von der Standardeingabe
gelesen. Fehlende Korpora werden einmalig heruntergeladen (ca. 1,1 GB).

`)
		flag.PrintDefaults()
	}
	dir := flag.String("dir", "corpus", "verzeichnis für die korpora")
	flag.Parse()
	if err := run(*dir, flag.Args()); err != nil {
		fmt.Fprintln(os.Stderr, "fehler:", err)
		os.Exit(1)
	}
}

func run(dir string, phrases []string) error {
	if len(phrases) == 0 {
		sc := bufio.NewScanner(os.Stdin)
		for sc.Scan() {
			if line := strings.TrimSpace(sc.Text()); line != "" && !strings.HasPrefix(line, "#") {
				phrases = append(phrases, line)
			}
		}
		if err := sc.Err(); err != nil {
			return err
		}
	}
	if len(phrases) == 0 {
		return fmt.Errorf("keine formulierung angegeben")
	}
	logf := func(msg string) { fmt.Fprintln(os.Stderr, msg) }
	for _, s := range corpus.Sources {
		if err := corpus.Ensure(dir, s, logf); err != nil {
			return fmt.Errorf("%s: %w", s.Name, err)
		}
	}
	counter := corpus.NewCounter(phrases)
	total := map[string]int{}
	for _, s := range corpus.Sources {
		logf("zähle in " + s.Name + " …")
		r, err := corpus.Open(filepath.Join(dir, s.File))
		if err != nil {
			return err
		}
		err = counter.Count(r, s.Column, total)
		r.Close()
		if err != nil {
			return fmt.Errorf("%s: %w", s.Name, err)
		}
	}
	for _, p := range phrases {
		fmt.Printf("%8d  %s\n", total[corpus.Key(p)], p)
	}
	return nil
}
