package server

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"papote/internal/store"
)

func TestAccessCode(t *testing.T) {
	st, _ := store.New(t.TempDir(), 0)
	h := New(fstest.MapFS{
		"index.html":           {Data: []byte("app")},
		"manifest.webmanifest": {Data: []byte("{}")},
		"assets/app.js":        {Data: []byte("js")},
	}, st, "geheimer code")
	do := func(method, path, body string, cookie *http.Cookie, hdr ...string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		for i := 0; i+1 < len(hdr); i += 2 {
			req.Header.Set(hdr[i], hdr[i+1])
		}
		if cookie != nil {
			req.AddCookie(cookie)
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec
	}
	syncBody := `{"name":"Jonas","progress":{}}`

	if rec := do("GET", "/", "", nil, "Accept", "text/html"); rec.Code != 401 || !strings.Contains(rec.Body.String(), `action="/access"`) {
		t.Errorf("app without cookie must show the login page, got %d %s", rec.Code, rec.Body)
	}
	if rec := do("GET", "/assets/app.js", "", nil); rec.Code != 401 || strings.Contains(rec.Body.String(), "js") {
		t.Errorf("assets without cookie: %d", rec.Code)
	}
	for _, p := range []string{"/manifest.webmanifest", "/access.css"} {
		if rec := do("GET", p, "", nil); rec.Code != 200 {
			t.Errorf("%s must be public, got %d", p, rec.Code)
		}
	}
	if rec := do("POST", "/api/sync", syncBody, nil); rec.Code != 401 {
		t.Errorf("sync without cookie: %d", rec.Code)
	}
	if rec := do("GET", "/api/access", "", nil); rec.Body.String() != "{\"granted\":false,\"required\":true}\n" {
		t.Errorf("status: %s", rec.Body)
	}
	if rec := do("POST", "/api/access", `{"code":"falsch"}`, nil); rec.Code != 401 || len(rec.Result().Cookies()) != 0 {
		t.Errorf("wrong code: %d", rec.Code)
	}
	if rec := do("POST", "/api/sync", syncBody, &http.Cookie{Name: accessCookie, Value: "geheimer code"}); rec.Code != 401 {
		t.Errorf("plain code as cookie must not work: %d", rec.Code)
	}

	rec := do("POST", "/api/access", `{"code":"  geheimer code "}`, nil, "X-Forwarded-Proto", "https")
	cookies := rec.Result().Cookies()
	if rec.Code != 204 || len(cookies) != 1 {
		t.Fatalf("right code: %d %v", rec.Code, cookies)
	}
	c := cookies[0]
	if !c.HttpOnly || !c.Secure || c.SameSite != http.SameSiteStrictMode || c.Path != "/" || c.MaxAge < 300*24*3600 || strings.Contains(c.Value, "geheim") {
		t.Errorf("cookie attributes: %+v", c)
	}
	rec = do("POST", "/api/sync", syncBody, c)
	if rec.Code != 200 || len(rec.Result().Cookies()) != 1 {
		t.Errorf("sync with cookie: %d, cookie refreshed: %v", rec.Code, rec.Result().Cookies())
	}
	if rec.Result().Cookies()[0].Secure {
		t.Error("cookie must not be Secure on plain http without proxy header")
	}
	if rec := do("GET", "/api/access", "", c); rec.Body.String() != "{\"granted\":true,\"required\":true}\n" {
		t.Errorf("status with cookie: %s", rec.Body)
	}
	if rec := do("GET", "/assets/app.js", "", c); rec.Code != 200 || rec.Body.String() != "js" {
		t.Errorf("assets with cookie: %d", rec.Code)
	}
}

func TestAccessForm(t *testing.T) {
	st, _ := store.New(t.TempDir(), 0)
	h := New(fstest.MapFS{"index.html": {Data: []byte("app")}}, st, "geheimer code")
	post := func(code string) *httptest.ResponseRecorder {
		req := httptest.NewRequest("POST", "/access", strings.NewReader("code="+code))
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec
	}
	rec := post("falsch")
	if rec.Code != 401 || !strings.Contains(rec.Body.String(), "pas le bon") || len(rec.Result().Cookies()) != 0 {
		t.Errorf("wrong code: %d %s", rec.Code, rec.Body)
	}
	if !strings.Contains(rec.Header().Get("Content-Security-Policy"), "form-action 'self'") {
		t.Error("CSP must allow the login form")
	}
	rec = post("geheimer+code")
	if rec.Code != 303 || rec.Header().Get("Location") != "/" || len(rec.Result().Cookies()) != 1 {
		t.Fatalf("right code: %d %v", rec.Code, rec.Result().Cookies())
	}
	req := httptest.NewRequest("GET", "/", nil)
	req.AddCookie(rec.Result().Cookies()[0])
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 200 || rec.Body.String() != "app" {
		t.Errorf("app with cookie: %d %s", rec.Code, rec.Body)
	}
}

func TestAccessRateLimit(t *testing.T) {
	a := newAccess("code")
	now := time.Date(2026, 12, 22, 12, 0, 0, 0, time.UTC)
	a.now = func() time.Time { return now }
	try := func(code string) int {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest("POST", "/api/access", strings.NewReader(`{"code":"`+code+`"}`))
		req.Header.Set("Content-Type", "application/json")
		a.loginHandler(rec, req)
		return rec.Code
	}
	for i := 0; i < failuresPerWin; i++ {
		if got := try("x"); got != 401 {
			t.Fatalf("attempt %d: %d", i, got)
		}
	}
	if got := try("code"); got != 429 {
		t.Errorf("expected 429 after %d failures, got %d", failuresPerWin, got)
	}
	now = now.Add(failureWindow)
	if got := try("code"); got != 204 {
		t.Errorf("expected access after window, got %d", got)
	}
}

func TestNoAccessCode(t *testing.T) {
	st, _ := store.New(t.TempDir(), 0)
	h := New(fstest.MapFS{}, st, "")
	req := httptest.NewRequest("POST", "/api/sync", strings.NewReader(`{"name":"Jonas","progress":{}}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 200 || len(rec.Result().Cookies()) != 0 {
		t.Errorf("without code sync must be open: %d %v", rec.Code, rec.Result().Cookies())
	}
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", "/", nil))
	if rec.Code == 401 {
		t.Error("without code the app must be open")
	}
}
