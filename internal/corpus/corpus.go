// Package corpus counts how often phrases occur in large French text
// collections. It is a development tool for checking content and is not part
// of the served app.
package corpus

import (
	"bufio"
	"compress/bzip2"
	"compress/gzip"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
)

type Source struct {
	Name string
	File string
	URL  string
	// Column is the 1-based tab-separated column holding the sentence, 0 for plain text.
	Column int
}

var Sources = []Source{
	{Name: "Tatoeba", File: "tatoeba-fra.tsv.bz2", URL: "https://downloads.tatoeba.org/exports/per_language/fra/fra_sentences.tsv.bz2", Column: 3},
	{Name: "TED2020", File: "ted2020-fr.txt.gz", URL: "https://object.pouta.csc.fi/OPUS-TED2020/v1/mono/fr.txt.gz"},
	{Name: "OpenSubtitles", File: "opensubtitles-fr.txt.gz", URL: "https://object.pouta.csc.fi/OPUS-OpenSubtitles/v2018/mono/fr.txt.gz"},
}

var cleaner = strings.NewReplacer(
	"’", "'", "‘", "'", "ʼ", "'",
	".", " ", ",", " ", ";", " ", ":", " ", "!", " ", "?", " ",
	"«", " ", "»", " ", "\"", " ", "“", " ", "”", " ", "„", " ", "…", " ", "(", " ", ")", " ",
)

// Tokenize lowercases, drops punctuation and splits after apostrophes, so
// "L'école" becomes "l'" and "école".
func Tokenize(s string) []string {
	s = cleaner.Replace(strings.ToLower(s))
	return strings.Fields(strings.ReplaceAll(s, "'", "' "))
}

type Counter struct {
	keys  map[string]bool
	first map[string]bool
	maxN  int
}

func NewCounter(phrases []string) *Counter {
	c := &Counter{keys: map[string]bool{}, first: map[string]bool{}}
	for _, p := range phrases {
		toks := Tokenize(p)
		if len(toks) == 0 {
			continue
		}
		c.keys[strings.Join(toks, " ")] = true
		c.first[toks[0]] = true
		c.maxN = max(c.maxN, len(toks))
	}
	return c
}

func Key(phrase string) string { return strings.Join(Tokenize(phrase), " ") }

func (c *Counter) countLine(line string, into map[string]int) {
	toks := Tokenize(line)
	for i, t := range toks {
		if !c.first[t] {
			continue
		}
		for n := 1; n <= c.maxN && i+n <= len(toks); n++ {
			if k := strings.Join(toks[i:i+n], " "); c.keys[k] {
				into[k]++
			}
		}
	}
}

// Count reads one sentence per line and adds the phrase counts to total.
func (c *Counter) Count(r io.Reader, column int, total map[string]int) error {
	const batchSize = 4096
	batches := make(chan []string, 8)
	var mu sync.Mutex
	var wg sync.WaitGroup
	for range runtime.NumCPU() {
		wg.Add(1)
		go func() {
			defer wg.Done()
			local := map[string]int{}
			for batch := range batches {
				for _, line := range batch {
					c.countLine(line, local)
				}
			}
			mu.Lock()
			for k, v := range local {
				total[k] += v
			}
			mu.Unlock()
		}()
	}
	sc := bufio.NewScanner(r)
	sc.Buffer(make([]byte, 1<<20), 1<<26)
	batch := make([]string, 0, batchSize)
	for sc.Scan() {
		line := sc.Text()
		if column > 0 {
			parts := strings.Split(line, "\t")
			if len(parts) < column {
				continue
			}
			line = parts[column-1]
		}
		if batch = append(batch, line); len(batch) == batchSize {
			batches <- batch
			batch = make([]string, 0, batchSize)
		}
	}
	batches <- batch
	close(batches)
	wg.Wait()
	return sc.Err()
}

// Open returns the decompressed content of a corpus file.
func Open(path string) (io.ReadCloser, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	buffered := bufio.NewReaderSize(f, 1<<20)
	switch filepath.Ext(path) {
	case ".bz2":
		return struct {
			io.Reader
			io.Closer
		}{bzip2.NewReader(buffered), f}, nil
	case ".gz":
		gz, err := gzip.NewReader(buffered)
		if err != nil {
			f.Close()
			return nil, err
		}
		return struct {
			io.Reader
			io.Closer
		}{gz, f}, nil
	}
	return f, nil
}

// Ensure downloads the source into dir unless the file is already there.
func Ensure(dir string, s Source, log func(string)) error {
	path := filepath.Join(dir, s.File)
	if _, err := os.Stat(path); err == nil {
		return nil
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	log(fmt.Sprintf("%s fehlt, lade %s", s.File, s.URL))
	resp, err := http.Get(s.URL)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("%s: %s", s.URL, resp.Status)
	}
	part, err := os.Create(path + ".part")
	if err != nil {
		return err
	}
	n, err := io.Copy(part, resp.Body)
	if cerr := part.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		os.Remove(part.Name())
		return err
	}
	log(fmt.Sprintf("%s geladen (%d MB)", s.File, n>>20))
	return os.Rename(part.Name(), path)
}
