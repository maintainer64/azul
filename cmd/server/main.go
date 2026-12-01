package main

import (
	"context"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/maintainer64/azul/internal/server"
	"github.com/maintainer64/azul/internal/storage"
	"github.com/maintainer64/azul/web"
)

func main() {
	if err := run(); err != nil {
		slog.Error("server stopped", "error", err)
		os.Exit(1)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	path := os.Getenv("AZUL_DB")
	if path == "" {
		path = "data/azul.sqlite"
	}
	if err := os.MkdirAll(filepath.Dir(path), 0750); err != nil {
		return err
	}
	store, err := storage.Open(path)
	if err != nil {
		return err
	}
	defer store.Close()
	app, err := server.New(store)
	if err != nil {
		return err
	}
	addr := os.Getenv("AZUL_ADDR")
	if addr == "" {
		addr = ":8080"
	}
	httpServer := &http.Server{Addr: addr, Handler: app.Handler(web.Assets(), os.Getenv("AZUL_SECURE_COOKIE") == "1"),
		BaseContext:       func(net.Listener) context.Context { return ctx },
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 15 * time.Second, IdleTimeout: 60 * time.Second}
	listener, err := net.Listen("tcp", addr)
	if err != nil {
		return err
	}
	workersDone := make(chan struct{})
	go func() {
		defer close(workersDone)
		app.Run(ctx)
	}()
	serverDone := make(chan error, 1)
	go func() { serverDone <- httpServer.Serve(listener) }()
	slog.Info("Azul listening", "address", listener.Addr())
	select {
	case err := <-serverDone:
		stop()
		<-workersDone
		return err
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		err := httpServer.Shutdown(shutdown)
		<-workersDone
		if serveErr := <-serverDone; !errors.Is(serveErr, http.ErrServerClosed) {
			return serveErr
		}
		return err
	}
}
