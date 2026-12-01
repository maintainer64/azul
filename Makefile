.PHONY: build test dev arena

build:
	npm --prefix web ci
	npm --prefix web run build
	mkdir -p bin
	CGO_ENABLED=0 go build -trimpath -tags embedweb -o bin/azul ./cmd/server

test:
	npm --prefix web run typecheck
	npm --prefix web test
	npm --prefix web run build
	go vet ./...
	go test -race -tags embedweb ./...
	npm --prefix web run test:e2e

dev:
	go run ./cmd/server

arena:
	AZUL_ARENA_SEEDS=24 go test ./internal/bot -run '^TestBotArena$$' -v -count=1
