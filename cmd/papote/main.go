package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"papote/internal/content"
	"papote/internal/server"
	"papote/internal/store"
	"papote/internal/vocab"
)

const usage = `papote <befehl> [optionen]

Befehle:
  serve          gebaute App ausliefern
  validate       Übungsinhalte prüfen
  import-vocab   Vokabel-Export (CSV) nach content/vocab/vocab.json übernehmen

"papote <befehl> -h" zeigt die Optionen.
`

func main() {
	if len(os.Args) < 2 {
		fmt.Fprint(os.Stderr, usage)
		os.Exit(2)
	}
	var err error
	switch cmd, args := os.Args[1], os.Args[2:]; cmd {
	case "serve":
		err = serve(args)
	case "validate":
		err = validate(args)
	case "import-vocab":
		err = importVocab(args)
	case "-h", "--help", "help":
		fmt.Print(usage)
	default:
		fmt.Fprintf(os.Stderr, "unbekannter befehl %q\n\n%s", cmd, usage)
		os.Exit(2)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "fehler:", err)
		os.Exit(1)
	}
}

func serve(args []string) error {
	fs := flag.NewFlagSet("serve", flag.ExitOnError)
	addr := fs.String("addr", ":8080", "listen-adresse")
	dir := fs.String("dir", "dist", "verzeichnis mit der gebauten app")
	data := fs.String("data", "data", "verzeichnis für den lernstand der nutzer")
	maxUsers := fs.Int("max-users", 50, "höchstzahl an nutzern (0 = unbegrenzt)")
	_ = fs.Parse(args)

	if _, err := os.Stat(*dir + "/index.html"); err != nil {
		log.Printf("warnung: %s/index.html fehlt, es läuft nur die api ('npm run build' ausführen)", *dir)
	}
	st, err := store.New(*data, *maxUsers)
	if err != nil {
		return fmt.Errorf("datenverzeichnis %s: %w", *data, err)
	}
	code := strings.TrimSpace(os.Getenv("PAPOTE_ACCESS_CODE"))
	if code == "" {
		log.Printf("warnung: PAPOTE_ACCESS_CODE ist nicht gesetzt, jeder kann lernstände lesen und schreiben")
	}
	srv := &http.Server{
		Addr:              *addr,
		Handler:           server.New(os.DirFS(*dir), st, code),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	go func() {
		<-ctx.Done()
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = srv.Shutdown(shutdown)
	}()
	log.Printf("papote auf %s, dateien aus %s, daten in %s", *addr, *dir, *data)
	if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

func validate(args []string) error {
	fs := flag.NewFlagSet("validate", flag.ExitOnError)
	root := fs.String("content", "content", "inhaltsverzeichnis")
	_ = fs.Parse(args)

	rep, err := content.Validate(*root)
	if err != nil {
		return err
	}
	for _, w := range rep.Warnings {
		fmt.Println("warnung:", w)
	}
	if len(rep.Errors) > 0 {
		fmt.Fprintln(os.Stderr, strings.Join(rep.Errors, "\n"))
		return fmt.Errorf("%d fehler im inhalt", len(rep.Errors))
	}
	fmt.Printf("inhalt ok: %d übungen\n", rep.Exercises)
	return nil
}

func importVocab(args []string) error {
	fs := flag.NewFlagSet("import-vocab", flag.ExitOnError)
	def := vocab.DefaultColumns()
	out := fs.String("out", "content/vocab/vocab.json", "zieldatei")
	dry := fs.Bool("dry-run", false, "nur anzeigen, nichts schreiben")
	cols := vocab.Columns{}
	fs.StringVar(&cols.FR, "col-fr", def.FR, "spalte mit dem französischen wort")
	fs.StringVar(&cols.Meaning, "col-meaning", def.Meaning, "spalte mit der bedeutung")
	fs.StringVar(&cols.Example, "col-example", def.Example, "spalte mit beispielsatz (optional)")
	fs.StringVar(&cols.Added, "col-added", def.Added, "spalte mit lerndatum (optional)")
	fs.Usage = func() {
		fmt.Fprintln(fs.Output(), "papote import-vocab [optionen] <export.csv>\n\nErsetzt die Vokabelliste komplett durch den Export.")
		fs.PrintDefaults()
	}
	_ = fs.Parse(args)
	if fs.NArg() != 1 {
		fs.Usage()
		return errors.New("genau eine csv-datei angeben")
	}

	st, err := vocab.Import(fs.Arg(0), *out, cols, *dry)
	if err != nil {
		return err
	}
	fmt.Printf("%d wörter, %d neu, %d entfernt, %d doppelt übersprungen\n", st.Total, st.New, st.Removed, st.Duplicates)
	if n := len(st.NewWords); n > 0 && n <= 30 {
		fmt.Println("neu:", strings.Join(st.NewWords, ", "))
	}
	if *dry {
		fmt.Println("(dry-run, nichts geschrieben)")
	} else {
		fmt.Println("geschrieben:", *out)
	}
	return nil
}
