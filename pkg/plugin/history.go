package plugin

import (
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/grafana/grafana-plugin-sdk-go/backend"
	"github.com/grafana/grafana-plugin-sdk-go/backend/log"
)

const (
	// userHeader names the person whose conversations are asked for. Telopi's API
	// believes it only from this backend, which takes it from Grafana, never the browser.
	userHeader = "X-Telopi-User"

	maxChats       = 100
	maxMessages    = 200
	maxConnections = 20
	maxTools       = 100
	maxLine        = 200 // a name or a sentence about a source
	// maxHistoryBody has room for maxMessages of the longest question and answer.
	maxHistoryBody = 4 << 20
)

// chatID is a conversation's id: the only text of the browser's put in the API's address.
var chatID = regexp.MustCompile(`^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$`)

// History serves a person's own earlier conversations and what Telopi AI may look at,
// both from Telopi's API with the Grafana pod's token.
type History struct {
	// URL is the API's address without the route, as http://api:8093/assistant.
	URL       string
	TokenPath string
	Client    *http.Client
}

// Chat is one conversation in the list.
type Chat struct {
	ID       string    `json:"id"`
	Title    string    `json:"title"`
	Messages int       `json:"messages"`
	LastAt   time.Time `json:"last_at"`
}

// Chats is what GET /chats returns: the conversations, the one asked in last
// first, and how many days a message is kept (0 when the API did not say).
type Chats struct {
	Chats []Chat `json:"chats"`
	Days  int    `json:"days"`
}

// Message is one earlier question and its answer.
type Message struct {
	ID          string       `json:"id"`
	Question    string       `json:"question"`
	Text        string       `json:"text"`
	Suggestions []Suggestion `json:"suggestions"`
	AskedAt     time.Time    `json:"asked_at"`
}

// Connection is one source Telopi AI may look at, and Does what it may do there.
type Connection struct {
	ID          string   `json:"id"`
	Name        string   `json:"name"`
	Description string   `json:"description"`
	Status      string   `json:"status"`
	Access      string   `json:"access"`
	Does        []string `json:"does"`
}

var allowedStatuses = map[string]bool{"on": true, "ai-off": true, "unavailable": true}

// List is GET /chats.
func (h *History) List(w http.ResponseWriter, r *http.Request) {
	var in Chats
	if !h.call(w, r, "/chats", true, &in) {
		return
	}
	out := Chats{Chats: []Chat{}}
	if in.Days > 0 {
		out.Days = in.Days
	}
	for _, c := range in.Chats {
		if len(out.Chats) == maxChats {
			break
		}
		if chatID.MatchString(c.ID) {
			c.Title = truncate(plain(c.Title), maxQuestion)
			out.Chats = append(out.Chats, c)
		}
	}
	writeJSON(w, http.StatusOK, out)
}

// Open is GET /chats/{chat}. Its links pass the same allowlist as a new answer's.
func (h *History) Open(w http.ResponseWriter, r *http.Request) {
	path, ok := chatPath(w, r)
	if !ok {
		return
	}
	var in struct {
		Messages []struct {
			ID       string    `json:"id"`
			Question string    `json:"question"`
			AskedAt  time.Time `json:"asked_at"`
			apiResponse
		} `json:"messages"`
	}
	if !h.call(w, r, path, true, &in) {
		return
	}
	out := []Message{}
	for _, m := range in.Messages {
		if len(out) == maxMessages {
			break
		}
		a := sanitize(m.apiResponse)
		out = append(out, Message{ID: m.ID, Question: truncate(plain(m.Question), maxQuestion),
			Text: a.Text, Suggestions: a.Suggestions, AskedAt: m.AskedAt})
	}
	writeJSON(w, http.StatusOK, map[string]any{"messages": out})
}

// Delete is DELETE /chats/{chat}, or all of the person's with DELETE /chats.
func (h *History) Delete(w http.ResponseWriter, r *http.Request) {
	path := "/chats"
	if r.PathValue("chat") != "" {
		var ok bool
		if path, ok = chatPath(w, r); !ok {
			return
		}
	}
	if h.call(w, r, path, true, nil) {
		w.WriteHeader(http.StatusNoContent)
	}
}

// Connections is GET /connections. It is about this Grafana, not a person, so a
// visitor without a login gets it too.
func (h *History) Connections(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Connections []struct {
			Connection
			Tools []struct {
				Does string `json:"does"`
			} `json:"tools"`
		} `json:"connections"`
	}
	if !h.call(w, r, "/connections", false, &in) {
		return
	}
	out := []Connection{}
	for _, c := range in.Connections {
		name := truncate(plain(c.Name), maxTitle)
		if len(out) == maxConnections || name == "" || !allowedStatuses[c.Status] {
			continue
		}
		does := []string{}
		for _, t := range c.Tools {
			if d := truncate(plain(t.Does), maxLine); d != "" && len(does) < maxTools {
				does = append(does, d)
			}
		}
		out = append(out, Connection{ID: truncate(plain(c.ID), maxTitle), Name: name,
			Description: truncate(plain(c.Description), maxLine), Status: c.Status,
			Access: truncate(plain(c.Access), maxTitle), Does: does})
	}
	writeJSON(w, http.StatusOK, map[string]any{"connections": out})
}

// login is the Grafana login of who asks, empty for a visitor.
func login(r *http.Request) string {
	if u := backend.PluginConfigFromContext(r.Context()).User; u != nil {
		return u.Login
	}
	return ""
}

func chatPath(w http.ResponseWriter, r *http.Request) (string, bool) {
	id := r.PathValue("chat")
	if !chatID.MatchString(id) {
		writeReason(w, http.StatusNotFound, "not-found")
		return "", false
	}
	return "/chats/" + id, true
}

// call sends r's method to the API's path and decodes a 200 into out. On anything
// else it answers w with a reason of its own, never the API's text, and reports false:
// 404 no-history (nobody's messages are kept here, or not this person's), 404
// not-found (that conversation is gone), 403 not-a-member (of the organization), 429, 503 (no token, or AI not set up) or 502.
func (h *History) call(w http.ResponseWriter, r *http.Request, path string, own bool, out any) bool {
	w.Header().Set("Cache-Control", "no-store")
	user := login(r)
	if own && user == "" {
		writeReason(w, http.StatusNotFound, "no-history")
		return false
	}
	token, err := readToken(h.TokenPath)
	if err != nil {
		writeReason(w, http.StatusServiceUnavailable, "assistant-not-configured")
		return false
	}
	req, err := http.NewRequestWithContext(r.Context(), r.Method, h.URL+path, nil)
	if err != nil {
		writeReason(w, http.StatusBadGateway, "assistant-unreachable")
		return false
	}
	req.Header.Set("Authorization", "Bearer "+token)
	if own {
		req.Header.Set(userHeader, user)
	}
	resp, err := h.Client.Do(req)
	if err != nil {
		log.DefaultLogger.Warn("Telopi history unreachable", "error", err)
		writeReason(w, http.StatusBadGateway, "assistant-unreachable")
		return false
	}
	defer func() { _ = resp.Body.Close() }()
	limit := int64(maxHistoryBody)
	if path == "/alerts" {
		limit = maxAlertsBody
	}
	raw, err := io.ReadAll(io.LimitReader(resp.Body, limit))
	if err != nil {
		writeReason(w, http.StatusBadGateway, "assistant-unreachable")
		return false
	}
	switch {
	case resp.StatusCode == http.StatusNoContent && out == nil:
		return true
	case resp.StatusCode == http.StatusOK && out != nil:
		if err := json.Unmarshal(raw, out); err != nil {
			writeReason(w, http.StatusBadGateway, "assistant-bad-answer")
			return false
		}
		return true
	case resp.StatusCode == http.StatusNotFound:
		var body struct {
			Reason string `json:"reason"`
		}
		_ = json.Unmarshal(raw, &body)
		// The API answers 204 when there was nothing to delete, so any other 404 is an API or
		// a proxy without the route: the messages may still be stored.
		if r.Method == http.MethodDelete && body.Reason != "no-history" {
			log.DefaultLogger.Warn("Telopi history could not delete", "status", resp.StatusCode)
			writeReason(w, http.StatusBadGateway, "assistant-failed")
			return false
		}
		reason := "not-found"
		// An API from before the history has no such route: no history either.
		if body.Reason == "no-history" || path == "/chats" {
			reason = "no-history"
		}
		writeReason(w, http.StatusNotFound, reason)
	case resp.StatusCode == http.StatusForbidden && reasonOf(raw) == "not-a-member":
		writeReason(w, http.StatusForbidden, "not-a-member")
	case resp.StatusCode == http.StatusTooManyRequests:
		seconds, err := strconv.Atoi(strings.TrimSpace(resp.Header.Get("Retry-After")))
		if err != nil || seconds < 0 {
			seconds = 0
		}
		writeRateLimited(w, min(seconds, 24*60*60))
	case resp.StatusCode == http.StatusServiceUnavailable:
		var body struct {
			Reason string `json:"reason"`
		}
		_ = json.Unmarshal(raw, &body)
		reason := "assistant-unavailable"
		if body.Reason == "assistant-not-configured" {
			reason = body.Reason
		}
		writeReason(w, http.StatusServiceUnavailable, reason)
	default:
		log.DefaultLogger.Warn("Telopi history failed", "status", resp.StatusCode)
		writeReason(w, http.StatusBadGateway, "assistant-failed")
	}
	return false
}

// reasonOf is the reason in an API error's body, empty when it gives none.
func reasonOf(raw []byte) string {
	var body struct {
		Reason string `json:"reason"`
	}
	_ = json.Unmarshal(raw, &body)
	return body.Reason
}
