package server

import (
	"net/http/httptest"
	"testing"
	"testing/fstest"
)

func TestHandler(t *testing.T) {
	h := Handler(fstest.MapFS{
		"index.html":           {Data: []byte("<!DOCTYPE html>")},
		"manifest.webmanifest": {Data: []byte("{}")},
		"assets/app-abc.js":    {Data: []byte("x")},
	})
	cases := []struct {
		method, path string
		status       int
		cache, ctype string
	}{
		{"GET", "/", 200, "no-cache", "text/html; charset=utf-8"},
		{"GET", "/assets/app-abc.js", 200, "public, max-age=31536000, immutable", "text/javascript; charset=utf-8"},
		{"GET", "/manifest.webmanifest", 200, "no-cache", "application/manifest+json"},
		{"GET", "/assets/", 404, "", ""},
		{"GET", "/../../etc/passwd", 404, "", ""},
		{"POST", "/", 405, "", ""},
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
