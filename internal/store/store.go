package store

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"golang.org/x/text/unicode/norm"
)

const MaxNameLen = 40

var (
	ErrInvalidName  = errors.New("invalid name")
	ErrTooManyUsers = errors.New("too many users")
)

type User struct {
	Name     string   `json:"name"`
	Progress Progress `json:"progress"`
}

type Store struct {
	dir      string
	maxUsers int
	mu       sync.Mutex
}

func New(dir string, maxUsers int) (*Store, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	return &Store{dir: dir, maxUsers: maxUsers}, nil
}

func CleanName(name string) (string, error) {
	name = strings.Join(strings.Fields(norm.NFC.String(name)), " ")
	if name == "" || utf8.RuneCountInString(name) > MaxNameLen {
		return "", ErrInvalidName
	}
	for _, r := range name {
		if unicode.IsControl(r) {
			return "", ErrInvalidName
		}
	}
	return name, nil
}

func (s *Store) path(name string) string {
	sum := sha256.Sum256([]byte(strings.ToLower(name)))
	return filepath.Join(s.dir, hex.EncodeToString(sum[:])+".json")
}

func (s *Store) load(path string) (User, bool, error) {
	var u User
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return u, false, nil
	}
	if err != nil {
		return u, false, err
	}
	return u, true, json.Unmarshal(data, &u)
}

func (s *Store) userCount() (int, error) {
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		return 0, err
	}
	n := 0
	for _, e := range entries {
		if strings.HasSuffix(e.Name(), ".json") {
			n++
		}
	}
	return n, nil
}

// Sync merges the client's progress into the stored progress of the named user,
// creating the user if needed, and returns the merged state.
func (s *Store) Sync(name string, client Progress, now time.Time) (User, error) {
	name, err := CleanName(name)
	if err != nil {
		return User{}, err
	}
	if err := client.Validate(now); err != nil {
		return User{}, fmt.Errorf("%w: %v", ErrInvalidProgress, err)
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	path := s.path(name)
	user, exists, err := s.load(path)
	if err != nil {
		return User{}, err
	}
	if !exists {
		n, err := s.userCount()
		if err != nil {
			return User{}, err
		}
		if s.maxUsers > 0 && n >= s.maxUsers {
			return User{}, ErrTooManyUsers
		}
		user.Name = name
	}
	user.Progress = Merge(user.Progress, client)
	return user, s.write(path, user)
}

var ErrInvalidProgress = errors.New("invalid progress")

func (s *Store) write(path string, u User) error {
	data, err := json.Marshal(u)
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(s.dir, ".tmp-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}
