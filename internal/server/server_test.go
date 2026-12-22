package server

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

	"papote/internal/store"
)

func TestStatic(t *testing.T) {
	st, _ := store.New(t.TempDir(), 0)
	h := New(fstest.MapFS{
		"index.html":           {Data: []byte("<!DOCTYPE html>")},
		"manifest.webmanifest": {Data: []byte("{}")},
		"assets/app-abc.js":    {Data: []byte("x")},
	}, st, "")
	cases := []struct {
		method, path string
		status       int
		cache, ctype string
	}{
		{"GET", "/", 200, "no-cache", "text/html; charset=utf-8"},
		{"GET", "/assets/app-abc.js", 200, "public, max-age=31536000, immutable", "text/javascript; charset=utf-8"},
		{"GET", "/manifest.webmanifest", 200, "no-cache", "application/manifest+json"},
		{"GET", "/assets/", 404, "", ""},
		{"GET", "/../../etc/passwd", 301, "", ""},
		{"GET", "/etc/passwd", 404, "", ""},
		{"POST", "/", 405, "", ""},
		{"GET", "/api/sync", 404, "no-store", "application/json"},
	}
	for _, c := range cases {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(c.method, c.path, nil))
		if rec.Code != c.status {
			t.Errorf("%s %s: status %d, want %d", c.method, c.path, rec.Code, c.status)
			continue
		}
		if c.cache != "" && rec.Header().Get("Cache-Control") != c.cache {
			t.Errorf("%s: cache %q, want %q", c.path, rec.Header().Get("Cache-Control"), c.cache)
		}
		if c.ctype != "" && rec.Header().Get("Content-Type") != c.ctype {
			t.Errorf("%s: content-type %q, want %q", c.path, rec.Header().Get("Content-Type"), c.ctype)
		}
		if rec.Header().Get("Content-Security-Policy") == "" {
			t.Errorf("%s: missing CSP", c.path)
		}
	}
}

func TestSync(t *testing.T) {
	st, _ := store.New(t.TempDir(), 1)
	h := New(fstest.MapFS{}, st, "")
	post := func(body, ctype string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest("POST", "/api/sync", strings.NewReader(body))
		req.Header.Set("Content-Type", ctype)
		h.ServeHTTP(rec, req)
		return rec
	}
	ok := post(`{"name":"Jonas","progress":{"version":1,"resetAt":0,"rules":{},"exercises":{},"days":{"2026-12-22":{"phone":6}}}}`, "application/json")
	if ok.Code != 200 {
		t.Fatalf("status %d: %s", ok.Code, ok.Body)
	}
	ok = post(`{"name":"jonas","progress":{"days":{"2026-12-22":{"desktop":4}}}}`, "application/json; charset=utf-8")
	var u store.User
	if err := json.Unmarshal(ok.Body.Bytes(), &u); err != nil || u.Name != "Jonas" || u.Progress.Days["2026-12-22"]["phone"] != 6 || u.Progress.Days["2026-12-22"]["desktop"] != 4 {
		t.Fatalf("unexpected response %d %s", ok.Code, ok.Body)
	}
	cases := []struct {
		body, ctype string
		status      int
	}{
		{`{"name":"Jonas","progress":{}}`, "text/plain", 415},
		{`{"name":"Jonas","progress":{},"extra":1}`, "application/json", 400},
		{`{"name":"","progress":{}}`, "application/json", 400},
		{`{"name":"Jonas","progress":{"rules":{"x":{"box":42}}}}`, "application/json", 400},
		{`{"name":"Alice","progress":{}}`, "application/json", 403},
		{`{"name":"Jonas","progress":{"rules":{"x":{"lastCorrectExercise":"` + strings.Repeat("a", 3<<20) + `"}}}}`, "application/json", 413},
	}
	for i, c := range cases {
		if rec := post(c.body, c.ctype); rec.Code != c.status {
			t.Errorf("case %d: status %d, want %d (%s)", i, rec.Code, c.status, rec.Body)
		}
	}
}
