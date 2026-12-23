package plugin

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"

	"github.com/grafana/grafana-plugin-sdk-go/backend/log"
)

// linkURL is the only kind of address POST /connect/links hands to the browser: the page
// at Telopi that asks the person to confirm.
var linkURL = regexp.MustCompile(`^https://([a-z0-9-]+\.)*telopi\.com(/app)?/confirm/[A-Za-z0-9_-]{43}$`)

// Connect serves the page Connect from Telopi's API (ADR-0101 in optiop/gaas): what it
// reads, and a link to the page at Telopi where a person confirms a change of a key.
// It holds no rules, and no answer of the API's has a password.
type Connect struct {
	// URL is the API's address without the route, as http://api:8093/assistant.
	URL       string
	TokenPath string
	Client    *http.Client
}

// linkRequest is what a link may be asked for. Telopi's API checks each field.
type linkRequest struct {
	Action      string `json:"action"`
	Key         string `json:"key,omitempty"`
	Name        string `json:"name,omitempty"`
	Platform    string `json:"platform,omitempty"`
	Environment string `json:"environment,omitempty"`
}

// Read serves GET /connect/{what} for one fixed what, with the API's answer as it is.
func (c *Connect) Read(what string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if raw, ok := c.call(w, r, http.MethodGet, what, nil, http.StatusOK); ok {
			writeJSON(w, http.StatusOK, raw)
		}
	}
}

// Link is POST /connect/links. Making a link changes nothing.
func (c *Connect) Link(w http.ResponseWriter, r *http.Request) {
	var in linkRequest
	if err := json.NewDecoder(io.LimitReader(r.Body, maxBody)).Decode(&in); err != nil {
		writeReason(w, http.StatusBadRequest, "bad-request")
		return
	}
	body, _ := json.Marshal(in)
	raw, ok := c.call(w, r, http.MethodPost, "links", body, http.StatusCreated)
	if !ok {
		return
	}
	var out struct {
		URL string `json:"url"`
	}
	if err := json.Unmarshal(raw, &out); err != nil || !linkURL.MatchString(out.URL) {
		// Not logged: the address is the link itself.
		log.DefaultLogger.Warn("Telopi connect: the link is not an address at Telopi")
		writeReason(w, http.StatusBadGateway, "bad-answer")
		return
	}
	writeJSON(w, http.StatusCreated, out)
}

// call asks the API for the person Grafana names. On anything but want it answers w with a
// reason of its own, never the API's text, and reports false.
func (c *Connect) call(w http.ResponseWriter, r *http.Request, method, what string, body []byte, want int) (json.RawMessage, bool) {
	w.Header().Set("Cache-Control", "no-store")
	user := login(r)
	if user == "" {
		writeReason(w, http.StatusForbidden, "not-a-member")
		return nil, false
	}
	token, err := readToken(c.TokenPath)
	if err != nil {
		writeReason(w, http.StatusNotFound, "connect-off")
		return nil, false
	}
	req, err := http.NewRequestWithContext(r.Context(), method, c.URL+"/connect/"+what, bytes.NewReader(body))
	if err != nil {
		writeReason(w, http.StatusBadGateway, "unreachable")
		return nil, false
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set(userHeader, user)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := c.Client.Do(req)
	if err != nil {
		log.DefaultLogger.Warn("Telopi connect unreachable", "what", what, "error", err)
		writeReason(w, http.StatusBadGateway, "unreachable")
		return nil, false
	}
	defer func() { _ = resp.Body.Close() }()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, maxHistoryBody))
	if err != nil {
		writeReason(w, http.StatusBadGateway, "unreachable")
		return nil, false
	}
	if resp.StatusCode == want {
		if !json.Valid(raw) {
			writeReason(w, http.StatusBadGateway, "bad-answer")
			return nil, false
		}
		return raw, true
	}
	var problem struct {
		Reason string `json:"reason"`
		Code   string `json:"code"`
	}
	_ = json.Unmarshal(raw, &problem)
	switch resp.StatusCode {
	case http.StatusBadRequest, http.StatusUnprocessableEntity:
		writeReason(w, http.StatusBadRequest, "not-valid")
	case http.StatusForbidden:
		writeReason(w, http.StatusForbidden, "not-a-member")
	case http.StatusNotFound:
		// The API's own "not found" has a code: that key is gone. Without one the switch is
		// off, or the API is older than this page.
		if problem.Code != "" && problem.Reason == "" {
			writeReason(w, http.StatusNotFound, "gone")
		} else {
			writeReason(w, http.StatusNotFound, "connect-off")
		}
	case http.StatusTooManyRequests:
		seconds, err := strconv.Atoi(strings.TrimSpace(resp.Header.Get("Retry-After")))
		if err != nil || seconds < 0 {
			seconds = 0
		}
		writeRateLimited(w, min(seconds, 24*60*60))
	case http.StatusNotImplemented:
		writeReason(w, http.StatusNotFound, "connect-off")
	default:
		log.DefaultLogger.Warn("Telopi connect failed", "what", what, "status", resp.StatusCode)
		writeReason(w, http.StatusBadGateway, "failed")
	}
	return nil, false
}
