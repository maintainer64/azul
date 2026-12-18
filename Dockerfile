# syntax=docker/dockerfile:1
FROM --platform=$BUILDPLATFORM node:22-bookworm-slim AS frontend
WORKDIR /src/web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
COPY docs/rules.md /src/docs/rules.md
RUN npm run build

FROM --platform=$BUILDPLATFORM golang:1.26-bookworm AS backend
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY cmd/ ./cmd/
COPY internal/ ./internal/
COPY web/assets*.go ./web/
COPY --from=frontend /src/web/dist ./web/dist
ARG TARGETOS TARGETARCH
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -tags embedweb -ldflags="-s -w" -o /out/azul ./cmd/server
RUN mkdir /data && chown 65532:65532 /data

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=backend /out/azul /azul
COPY --from=backend --chown=65532:65532 /data /data
ENV AZUL_ADDR=:8080 AZUL_DB=/data/uzor.sqlite
VOLUME ["/data"]
EXPOSE 8080
ENTRYPOINT ["/azul"]
