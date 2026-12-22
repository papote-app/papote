package server

import (
	"encoding/json"
	"errors"
	"io/fs"
	"log"
	"mime"
	"net/http"
	"path"
	"strings"
	"time"

	"papote/internal/store"
)

const csp = "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"

const maxBody = 2 << 20

func init() {
	_ = mime.AddExtensionType(".webmanifest", "application/manifest+json")
}

func New(root fs.FS, st *store.Store, accessCode string) http.Handler {
	a := newAccess(accessCode)
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/access", a.statusHandler)
	mux.HandleFunc("POST /api/access", a.loginHandler)
	mux.Handle("POST /api/sync", a.require(syncHandler(st)))
	mux.HandleFunc("POST /access", a.formHandler)
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		writeError(w, http.StatusNotFound, "not found")
	})
	mux.Handle("/", a.gate(Static(root)))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Content-Security-Policy", csp)
		mux.ServeHTTP(w, r)
	})
}

func Static(root fs.FS) http.Handler {
	files := http.FileServerFS(root)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			h.Set("Allow", "GET, HEAD")
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		p := path.Clean("/" + r.URL.Path)
		if name := strings.TrimPrefix(p, "/"); name != "" {
			if fi, err := fs.Stat(root, name); err == nil && fi.IsDir() {
				http.NotFound(w, r)
				return
			}
		}
		if strings.HasPrefix(p, "/assets/") {
			h.Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			h.Set("Cache-Control", "no-cache")
		}
		files.ServeHTTP(w, r)
	})
}

type syncRequest struct {
	Name     string         `json:"name"`
	Progress store.Progress `json:"progress"`
}

func syncHandler(st *store.Store) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req syncRequest
		if !decodeJSON(w, r, maxBody, &req) {
			return
		}
		user, err := st.Sync(req.Name, req.Progress, time.Now())
		switch {
		case errors.Is(err, store.ErrInvalidName):
			writeError(w, http.StatusBadRequest, "invalid name")
		case errors.Is(err, store.ErrInvalidProgress):
			writeError(w, http.StatusBadRequest, err.Error())
		case errors.Is(err, store.ErrTooManyUsers):
			writeError(w, http.StatusForbidden, "too many users")
		case err != nil:
			log.Printf("sync: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
		default:
			writeJSON(w, http.StatusOK, user)
		}
	})
}

func decodeJSON(w http.ResponseWriter, r *http.Request, limit int64, v any) bool {
	if ct, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); ct != "application/json" {
		writeError(w, http.StatusUnsupportedMediaType, "expected application/json")
		return false
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, limit))
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			writeError(w, http.StatusRequestEntityTooLarge, "request too large")
		} else {
			writeError(w, http.StatusBadRequest, "invalid json")
		}
		return false
	}
	return true
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}
