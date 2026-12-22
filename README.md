# papote

French grammar practice as a PWA for desktop and mobile. Learning progress stays in the browser.

Requirements: Node 24, Go 1.24.

```sh
npm install
npm run dev                                              # development server, reachable on the LAN
npm run build                                            # validate content, type-check, build to dist/
npm test                                                 # vitest + go test
npm run import-vocab -- --dry-run import/export.csv      # import vocabulary (writes only without --dry-run)
npm run serve                                            # serve dist/ on :8080
```

## Container

The image contains only the Go binary and the built app (based on `scratch`, runs as `nobody` on port 8080).
The `Containerfile` is meant for both Podman and Docker (both read `.dockerignore`).

Podman:

```sh
podman build -t papote -f Containerfile .
podman run --rm -p 8080:8080 papote
```

Docker:

```sh
docker build -t papote -f Containerfile .
docker run --rm -p 8080:8080 papote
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
    restart: unless-stopped
```

The app is then available at http://localhost:8080.

Installing the PWA on a phone requires HTTPS, so put a reverse proxy in front of the container.

See AGENTS.md for how content is structured and generated.
