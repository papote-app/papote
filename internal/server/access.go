package server

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"strings"
	"sync"
	"time"
)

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
		Path:     "/api",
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
	given := newAccess(strings.TrimSpace(req.Code)).token
	if !hmac.Equal([]byte(given), []byte(a.token)) {
		a.recordFailure()
		writeError(w, http.StatusUnauthorized, "wrong access code")
		return
	}
	a.setCookie(w, r)
	w.WriteHeader(http.StatusNoContent)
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
