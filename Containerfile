FROM docker.io/library/node:24-alpine AS web
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.ts tsconfig.json ./
COPY public public
COPY src src
COPY content content
RUN npm run build:web

FROM docker.io/library/golang:1.25-alpine AS bin
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY cmd cmd
COPY internal internal
COPY content content
RUN go test ./... && go run ./cmd/papote validate
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /papote ./cmd/papote
RUN mkdir -p /empty-data

FROM scratch
COPY --from=bin /papote /papote
COPY --from=web /src/dist /dist
COPY --from=bin --chown=65534:65534 /empty-data /data
USER 65534:65534
EXPOSE 8080
VOLUME /data
ENTRYPOINT ["/papote", "serve", "--dir", "/dist", "--data", "/data", "--addr", ":8080"]
