# papote

> [!NOTE]
> This app is built entirely with Claude. The generated code is not read or reviewed by the maintainer.

French grammar practice as a PWA for desktop and mobile. Learning progress is kept in the browser and synced to the server per user name, so it follows you across devices.

Exercises so far (fill-in-the-gap sentences, every answer is typed; UI in French, explanations in French or German):

- **Conjugation**: présent, passé composé, imparfait, futur proche, futur simple, conditionnel présent
- **Prepositions**: à, en, au, dans, sur, chez
- **Determiners**: articles (including where French has none), possessives, demonstratives, lui / leur; each area can be switched on and off
- **Relative pronouns**: qui, que, dont, où, lequel
- **Question words**: qui, que, quoi, où, quand, comment, pourquoi, combien, quel
- **Adverbs**: formation in -ment, adjective or adverb, très / beaucoup, position, comparison
- **Translation**: whole sentences from German to French

<p>
  <img src="docs/screenshots/home.png" alt="Start screen with streak, topics and filters" width="30%">
  <img src="docs/screenshots/exercise.png" alt="Exercise with feedback and rule explanation" width="30%">
  <img src="docs/screenshots/progress.png" alt="Progress per grammar rule" width="30%">
</p>

The app is protected by an access code shared by all users of an instance (`PAPOTE_ACCESS_CODE`). It is entered once per device; the server then sets a cookie valid for a year, renewed on every sync. Without the cookie the server only shows the code form (plus manifest and icons, which browsers fetch without cookies).
There are no personal passwords: anyone with the access code who knows a user name can use that profile. Without `PAPOTE_ACCESS_CODE`, app and sync are open to everyone (the server logs a warning).
Changing the code locks out every device: a device that has the app cached for offline use still opens it, but asks for the new code before it syncs again.

Requirements: Node 24, Go 1.24.

```sh
npm install
npm run dev                                              # development server, reachable on the LAN (needs `npm run serve` for the API)
npm run build                                            # validate content, type-check, build to dist/
npm test                                                 # vitest + go test
npm run import-vocab -- --dry-run import/export.csv      # import vocabulary (writes only without --dry-run)
npm run corpus-count -- "à vélo" "en vélo"               # count phrases in French text collections (see below)
npm run serve                                            # serve dist/ and the API on :8080, user data in ./data (no access code)
```

## Where the French comes from

All sentences, answers, German translations and grammar explanations are written by Claude, an AI model, following the writing rules in `AGENTS.md`. They are not taken from a textbook. Where possible the sentences use words from the maintainer's own vocabulary list. The content is generated once and stored as JSON files in `content/`; the app itself contains no AI and works offline. Answers are checked by fixed program code against those files.

What is done to keep the French correct:

- **Automatic checks** on every build: the files are complete and consistent, every rule has enough exercises, and every stored translation solution scores 100 %. These checks find broken files, not bad French.
- **Review by AI**: in December 2026 several Claude agents read every exercise and explanation, looking for wrong forms, answers that were missing although correct, unnatural sentences and wrong German translations. The clear findings were fixed.
- **Counting in human-written text**: when two phrasings compete, `npm run corpus-count` counts how often each occurs in large collections of French written or translated by people, and the more common one wins. Example: « prévisions météo » occurs 166 times, « prévision météo » 33 times.

What is not done: no native speaker has read the content. Expect occasional sentences that are correct but sound constructed, and gaps where a second answer would also be right.

The text collections are downloaded on first use into `corpus/` (about 1.1 GB, not part of the repository or the app) and are only used during development:

- [Tatoeba](https://tatoeba.org): everyday sentences written by volunteers
- [TED2020](https://opus.nlpl.eu/datasets/TED2020): subtitles of TED talks, translated by volunteers
- [OpenSubtitles](https://opus.nlpl.eu/datasets/OpenSubtitles): film and series subtitles, colloquial, of mixed quality

The last two come from the [OPUS](https://opus.nlpl.eu) collection.

## Container

The image contains only the Go binary and the built app (based on `scratch`, runs as `nobody` on port 8080).
Put the access code into a `.env` file next to `compose.yaml` (gitignored), e.g. `PAPOTE_ACCESS_CODE=several random words`. It is typed once per device, so prefer a long phrase over cryptic characters; wrong codes are limited to 5 per minute.
User progress is stored in `/data`, which `compose.yaml` keeps in the named volume `papote-data`, so it survives rebuilds.
For a bind mount instead, the host directory must be writable by UID 65534. At most 50 users can be created by default (`--max-users`).
The `Containerfile` and `compose.yaml` are meant for both Podman and Docker (both read `.dockerignore`).

Docker:

```sh
docker compose up -d --build      # build and start; run again after pulling changes
docker compose logs -f
docker compose down               # stop; the data volume is kept
```

Podman: the same commands with `podman compose`, which needs `podman-compose` or `docker-compose` installed as provider:

```sh
podman compose up -d --build
podman compose logs -f
podman compose down
```

The app is then available at http://localhost:8080.

## Prebuilt image

GitHub Actions publishes `ghcr.io/papote-app/papote` (linux/amd64): `latest` on every push to `main`, `X.Y.Z` and `X.Y` for version tags like `v1.2.0` (`git tag v1.2.0 && git push origin v1.2.0`).
Pull requests are only built, not published.

To run it without the source code, use this `compose.yaml`:

```yaml
services:
  papote:
    image: ghcr.io/papote-app/papote:latest
    environment:
      PAPOTE_ACCESS_CODE: ${PAPOTE_ACCESS_CODE:?set PAPOTE_ACCESS_CODE in .env}
    ports:
      - "8080:8080"
    volumes:
      - papote-data:/data
    restart: unless-stopped

volumes:
  papote-data:
```

```sh
docker compose pull && docker compose up -d    # start or update (podman compose works the same)
```

## HTTPS

Installing the PWA on a phone requires HTTPS, so put a reverse proxy in front of the container. App and API share one origin, a single endpoint is enough.

See AGENTS.md for how content is structured and generated.
