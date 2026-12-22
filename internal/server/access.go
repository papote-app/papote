package server

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"html/template"
	"io/fs"
	"net/http"
	"strings"
	"sync"
	"time"
)

//go:embed gate
var gateFiles embed.FS

var loginPage = template.Must(template.ParseFS(gateFiles, "gate/login.html"))

var publicPaths = map[string]bool{
	"/access.css":           true,
	"/manifest.webmanifest": true,
	"/icon.svg":             true,
	"/icon-192.png":         true,
	"/icon-512.png":         true,
}

const (
	accessCookie   = "papote_access"
	accessMaxAge   = 365 * 24 * time.Hour
	failureWindow  = time.Minute
	failuresPerWin = 5
)

type access struct {
	token string
	now   func() time.Time

	mu          sync.Mutex
	windowStart time.Time
	failures    int
}

func newAccess(code string) *access {
	a := &access{now: time.Now}
	if code != "" {
		mac := hmac.New(sha256.New, []byte(code))
		mac.Write([]byte("papote-access-v1"))
		a.token = hex.EncodeToString(mac.Sum(nil))
	}
	return a
}

func (a *access) required() bool { return a.token != "" }

func (a *access) granted(r *http.Request) bool {
	if !a.required() {
		return true
	}
	c, err := r.Cookie(accessCookie)
	return err == nil && hmac.Equal([]byte(c.Value), []byte(a.token))
}

func (a *access) setCookie(w http.ResponseWriter, r *http.Request) {
	if !a.required() {
		return
	}
	http.SetCookie(w, &http.Cookie{
		Name:     accessCookie,
		Value:    a.token,
		Path:     "/",
		MaxAge:   int(accessMaxAge.Seconds()),
		HttpOnly: true,
		Secure:   r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https",
		SameSite: http.SameSiteStrictMode,
	})
}

// allowAttempt is a global limit on wrong codes: behind a reverse proxy all
// clients share one address, so there is nothing meaningful to key on.
func (a *access) allowAttempt() bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	if now := a.now(); now.Sub(a.windowStart) >= failureWindow {
		a.windowStart = now
		a.failures = 0
	}
	return a.failures < failuresPerWin
}

func (a *access) recordFailure() {
	a.mu.Lock()
	a.failures++
	a.mu.Unlock()
}

func (a *access) statusHandler(w http.ResponseWriter, r *http.Request) {
	ok := a.granted(r)
	if ok {
		a.setCookie(w, r)
	}
	writeJSON(w, http.StatusOK, map[string]bool{"required": a.required(), "granted": ok})
}

func (a *access) loginHandler(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Code string `json:"code"`
	}
	if !decodeJSON(w, r, 4<<10, &req) {
		return
	}
	if !a.required() {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if !a.allowAttempt() {
		writeError(w, http.StatusTooManyRequests, "too many attempts")
		return
	}
	if !a.check(req.Code) {
		writeError(w, http.StatusUnauthorized, "wrong access code")
		return
	}
	a.setCookie(w, r)
	w.WriteHeader(http.StatusNoContent)
}

func (a *access) check(code string) bool {
	given := newAccess(strings.TrimSpace(code)).token
	if !hmac.Equal([]byte(given), []byte(a.token)) {
		a.recordFailure()
		return false
	}
	return true
}

func (a *access) formHandler(w http.ResponseWriter, r *http.Request) {
	if !a.required() {
		http.Redirect(w, r, "/", http.StatusSeeOther)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 4<<10)
	if err := r.ParseForm(); err != nil {
		renderLogin(w, http.StatusBadRequest, "Requête invalide.")
		return
	}
	if !a.allowAttempt() {
		renderLogin(w, http.StatusTooManyRequests, "Trop d'essais. Réessaie dans une minute.")
		return
	}
	if !a.check(r.PostForm.Get("code")) {
		renderLogin(w, http.StatusUnauthorized, "Ce code d'accès n'est pas le bon.")
		return
	}
	a.setCookie(w, r)
	http.Redirect(w, r, "/", http.StatusSeeOther)
}

func renderLogin(w http.ResponseWriter, status int, msg string) {
	var buf bytes.Buffer
	if err := loginPage.Execute(&buf, struct{ Error string }{msg}); err != nil {
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_, _ = w.Write(buf.Bytes())
}

// gate keeps the app itself behind the access code. Manifest and icons stay
// public because browsers fetch them without cookies.
func (a *access) gate(next http.Handler) http.Handler {
	css, _ := fs.ReadFile(gateFiles, "gate/access.css")
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/access.css" {
			w.Header().Set("Content-Type", "text/css; charset=utf-8")
			w.Header().Set("Cache-Control", "no-cache")
			_, _ = w.Write(css)
			return
		}
		if a.granted(r) || publicPaths[r.URL.Path] || (r.Method != http.MethodGet && r.Method != http.MethodHead) {
			next.ServeHTTP(w, r)
			return
		}
		if r.Header.Get("Sec-Fetch-Mode") == "navigate" || strings.Contains(r.Header.Get("Accept"), "text/html") {
			renderLogin(w, http.StatusUnauthorized, "")
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		http.Error(w, "access code required", http.StatusUnauthorized)
	})
}

func (a *access) require(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !a.granted(r) {
			writeError(w, http.StatusUnauthorized, "access code required")
			return
		}
		a.setCookie(w, r)
		next.ServeHTTP(w, r)
	})
}
