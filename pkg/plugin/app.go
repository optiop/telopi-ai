package plugin

import (
	"context"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/grafana/grafana-plugin-sdk-go/backend"
	"github.com/grafana/grafana-plugin-sdk-go/backend/instancemgmt"
	"github.com/grafana/grafana-plugin-sdk-go/backend/resource/httpadapter"
)

// App is the plugin instance. Its resource routes are POST /ask, a person's own
// conversations (/chats), what Telopi AI may look at (GET /connections), the alerts with what
// it found about each (GET /alerts, GET /findings/{finding}) and what the page Connect shows
// (/connect/...).
type App struct {
	backend.CallResourceHandler
}

var (
	_ backend.CallResourceHandler   = (*App)(nil)
	_ instancemgmt.InstanceDisposer = (*App)(nil)
)

// sharedLimiter is the one limit every instance uses. Grafana makes a new instance
// whenever the plugin's settings are saved, and one per org; a limiter per instance
// would start empty each time, so an org Admin could reset it by saving settings.
var sharedLimiter = NewLimiter()

// NewApp builds the instance Grafana calls. Telopi's API address is a constant, which
// the environment variable TELOPI_ASSISTANT_URL overrides (local development, tests).
func NewApp(_ context.Context, _ backend.AppInstanceSettings) (instancemgmt.Instance, error) {
	url := os.Getenv("TELOPI_ASSISTANT_URL")
	if url == "" {
		url = DefaultAssistantURL
	}
	return &App{CallResourceHandler: httpadapter.New(routes(url, DefaultTokenPath))}, nil
}

// routes serves every resource route from Telopi's API, whose POST /assistant/ask is at askURL.
func routes(askURL, tokenPath string) *http.ServeMux {
	mux := http.NewServeMux()
	mux.Handle("/ask", &Asker{
		URL:       askURL,
		TokenPath: tokenPath,
		Client:    &http.Client{Timeout: AskTimeout},
		Limiter:   sharedLimiter,
	})
	history := &History{
		URL:       strings.TrimSuffix(askURL, "/ask"),
		TokenPath: tokenPath,
		Client:    &http.Client{Timeout: HistoryTimeout},
	}
	mux.HandleFunc("GET /chats", history.List)
	mux.HandleFunc("DELETE /chats", history.Delete)
	mux.HandleFunc("GET /chats/{chat}", history.Open)
	mux.HandleFunc("DELETE /chats/{chat}", history.Delete)
	mux.HandleFunc("GET /connections", history.Connections)
	mux.HandleFunc("GET /alerts", history.Alerts)
	mux.HandleFunc("GET /findings/{finding}", history.Finding)
	connect := &Connect{URL: history.URL, TokenPath: tokenPath, Client: history.Client}
	for _, what := range []string{"platforms", "integrations", "keys"} {
		mux.HandleFunc("GET /connect/"+what, connect.Read(what))
	}
	mux.HandleFunc("POST /connect/links", connect.Link)
	return mux
}

// Dispose is called when Grafana replaces the instance; there is nothing to release.
func (a *App) Dispose() {}

// AskTimeout bounds a whole call to Telopi's API: the model looks things up in this
// Grafana before it answers, for at most 45 s (optiop/gaas, answerWithin). Under the
// 60 s after which CloudFront gives up.
const AskTimeout = 50 * time.Second

// HistoryTimeout bounds a call for the history: the API asks this Grafana how the
// person signed in, then reads its database.
const HistoryTimeout = 15 * time.Second
