# papote

French grammar practice as a PWA for desktop and mobile. Learning progress is kept in the browser and synced to the server per user name, so it follows you across devices.

There are no passwords: anyone who knows a user name can use that profile.

Requirements: Node 24, Go 1.24.

```sh
npm install
npm run dev                                              # development server, reachable on the LAN (needs `npm run serve` for the API)
npm run build                                            # validate content, type-check, build to dist/
npm test                                                 # vitest + go test
npm run import-vocab -- --dry-run import/export.csv      # import vocabulary (writes only without --dry-run)
npm run serve                                            # serve dist/ and the API on :8080, user data in ./data
```

## Container

The image contains only the Go binary and the built app (based on `scratch`, runs as `nobody` on port 8080).
User progress is stored in `/data`: mount a volume there, otherwise it is lost when the container is recreated.
For a bind mount, the host directory must be writable by UID 65534. At most 50 users can be created by default (`--max-users`).
The `Containerfile` is meant for both Podman and Docker (both read `.dockerignore`).

Podman:

```sh
podman build -t papote -f Containerfile .
podman run --rm -p 8080:8080 -v papote-data:/data papote
```

Docker:

```sh
docker build -t papote -f Containerfile .
docker run --rm -p 8080:8080 -v papote-data:/data papote
```

Docker Compose:

```yaml
services:
  papote:
    build:
      context: .
      dockerfile: Containerfile
    ports:
      - "8080:8080"
    volumes:
      - papote-data:/data
    restart: unless-stopped

volumes:
  papote-data:
```

The app is then available at http://localhost:8080.

Installing the PWA on a phone requires HTTPS, so put a reverse proxy in front of the container. App and API share one origin, a single endpoint is enough.

See AGENTS.md for how content is structured and generated.
