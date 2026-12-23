package plugin

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/grafana/grafana-plugin-sdk-go/backend"
)

const aChat = "11111111-1111-4111-8111-111111111111"

// historyAPI starts a fake Telopi API that notes each request as "METHOD path user".
func historyAPI(t *testing.T, status int, body string, header map[string]string) (*History, *[]string) {
	t.Helper()
	var got []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer tok" {
			t.Errorf("Authorization = %q", r.Header.Get("Authorization"))
		}
		got = append(got, strings.TrimSpace(r.Method+" "+r.URL.Path+" "+r.Header.Get("X-Telopi-User")))
		for k, v := range header {
			w.Header().Set(k, v)
		}
		w.WriteHeader(status)
		if status != http.StatusNoContent {
			_, _ = w.Write([]byte(body))
		}
	}))
	t.Cleanup(srv.Close)
	return &History{URL: srv.URL + "/assistant", TokenPath: tokenFile(t, "tok")}, &got
}

// request calls one of h's routes as the Grafana user login ("" is a visitor). The
// browser's own X-Telopi-User must never count.
func request(h *History, method, path, login string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, nil)
	req.Header.Set("X-Telopi-User", "victim@acme.example")
	var pc backend.PluginContext
	if login != "" {
		pc.User = &backend.User{Login: login}
	}
	rec := httptest.NewRecorder()
	routes(h.URL+"/ask", h.TokenPath).ServeHTTP(rec, req.WithContext(backend.WithPluginContext(context.Background(), pc)))
	return rec
}

func TestHistoryListsTheCallersOwnConversations(t *testing.T) {
	h, got := historyAPI(t, 200, `{"days":30,"chats":[
		{"id":"`+aChat+`","title":"Is my website up?\u0007","messages":2,"last_at":"2026-12-22T10:42:00Z"},
		{"id":"../ask","title":"no id","messages":1,"last_at":"2026-12-22T10:42:00Z"}]}`, nil)
	rec := request(h, http.MethodGet, "/chats", "ada@acme.example")
	var out Chats
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil || rec.Code != 200 {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
	if len(out.Chats) != 1 || out.Chats[0].Title != "Is my website up?" || out.Chats[0].Messages != 2 || out.Days != 30 {
		t.Errorf("chats = %+v", out)
	}
	if want := "GET /assistant/chats ada@acme.example"; len(*got) != 1 || (*got)[0] != want {
		t.Errorf("asked %q, want %q: the login is Grafana's, not the browser's", *got, want)
	}
	if rec.Header().Get("Cache-Control") != "no-store" {
		t.Error("a person's messages may be cached")
	}
}

func TestHistoryOpensOneAndKeepsOnlyKnownLinks(t *testing.T) {
	h, got := historyAPI(t, 200, `{"messages":[{"id":"m","question":"q","text":"a","asked_at":"2026-12-22T10:42:00Z","suggestions":[
		{"title":"Alerts","why":"w","to":{"kind":"route","path":"/alerting/list"}},
		{"title":"Bad","why":"w","to":{"kind":"route","path":"https://evil.example"}}]}]}`, nil)
	rec := request(h, http.MethodGet, "/chats/"+aChat, "ada@acme.example")
	var out struct {
		Messages []Message `json:"messages"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil || len(out.Messages) != 1 {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
	m := out.Messages[0]
	if m.Question != "q" || m.Text != "a" || m.AskedAt.IsZero() || len(m.Suggestions) != 1 || m.Suggestions[0].Title != "Alerts" {
		t.Errorf("message = %+v", m)
	}
	if (*got)[0] != "GET /assistant/chats/"+aChat+" ada@acme.example" {
		t.Errorf("asked %q", *got)
	}
}

func TestHistoryDeletesOneOrAll(t *testing.T) {
	h, got := historyAPI(t, http.StatusNoContent, "", nil)
	for _, path := range []string{"/chats/" + aChat, "/chats"} {
		if rec := request(h, http.MethodDelete, path, "ada@acme.example"); rec.Code != http.StatusNoContent {
			t.Errorf("DELETE %s = %d %s", path, rec.Code, rec.Body)
		}
	}
	if len(*got) != 2 || (*got)[0] != "DELETE /assistant/chats/"+aChat+" ada@acme.example" || (*got)[1] != "DELETE /assistant/chats ada@acme.example" {
		t.Errorf("asked %q", *got)
	}
	// Not an id: never "delete all", and nothing reaches the API.
	for _, id := range []string{"x", "..%2Fchats", "%20"} {
		if rec := request(h, http.MethodDelete, "/chats/"+id, "ada@acme.example"); rec.Code != http.StatusNotFound {
			t.Errorf("DELETE /chats/%s = %d", id, rec.Code)
		}
	}
	if len(*got) != 2 {
		t.Errorf("asked %q", *got)
	}
}

func TestHistoryIsNobodysWithoutALoginOrAToken(t *testing.T) {
	h, got := historyAPI(t, 200, `{"chats":[]}`, nil)
	if rec := request(h, http.MethodGet, "/chats", ""); rec.Code != 404 || !strings.Contains(rec.Body.String(), `"no-history"`) {
		t.Errorf("a visitor: %d %s", rec.Code, rec.Body)
	}
	h.TokenPath = filepath.Join(t.TempDir(), "missing")
	for _, path := range []string{"/chats", "/connections"} {
		if rec := request(h, http.MethodGet, path, "ada"); rec.Code != 503 || !strings.Contains(rec.Body.String(), `"assistant-not-configured"`) {
			t.Errorf("%s without a token: %d %s", path, rec.Code, rec.Body)
		}
	}
	if len(*got) != 0 {
		t.Errorf("asked %q", *got)
	}
}

func TestHistoryAnswersWithItsOwnReasons(t *testing.T) {
	for _, tt := range []struct {
		name, path string
		status     int
		body       string
		want       int
		reason     string
	}{
		{"switched off", "/chats", 404, `{"reason":"no-history"}`, 404, "no-history"},
		{"an API without the route", "/chats", 404, "404 page not found", 404, "no-history"},
		{"no history, one conversation", "/chats/" + aChat, 404, `{"reason":"no-history"}`, 404, "no-history"},
		{"a conversation that is gone", "/chats/" + aChat, 404, `{"title":"secret text"}`, 404, "not-found"},
		{"an API without connections", "/connections", 404, "404 page not found", 404, "not-found"},
		{"too often", "/chats", 429, "", 429, "rate-limited"},
		{"the API down", "/chats", 503, `no healthy upstream`, 503, "assistant-unavailable"},
		{"an API without a cluster", "/connections", 503, `{"reason":"assistant-not-configured"}`, 503, "assistant-not-configured"},
		{"an error", "/chats", 502, "secret text", 502, "assistant-failed"},
		{"a refused token", "/chats", 401, "secret text", 502, "assistant-failed"},
		{"no JSON", "/chats", 200, "secret text", 502, "assistant-bad-answer"},
	} {
		h, _ := historyAPI(t, tt.status, tt.body, map[string]string{"Retry-After": "7"})
		rec := request(h, http.MethodGet, tt.path, "ada@acme.example")
		if rec.Code != tt.want || !strings.Contains(rec.Body.String(), `"`+tt.reason+`"`) || strings.Contains(rec.Body.String(), "secret") {
			t.Errorf("%s: %d %s, want %d %s", tt.name, rec.Code, rec.Body, tt.want, tt.reason)
		}
	}
}

func TestDeletedOnlyWhenTheAPISaysSo(t *testing.T) {
	for _, tt := range []struct {
		body   string
		want   int
		reason string
	}{
		{"404 page not found", 502, "assistant-failed"},
		{`{"reason":"not-found"}`, 502, "assistant-failed"},
		{`{"reason":"no-history"}`, 404, "no-history"},
	} {
		for _, path := range []string{"/chats", "/chats/" + aChat} {
			h, _ := historyAPI(t, 404, tt.body, nil)
			rec := request(h, http.MethodDelete, path, "ada@acme.example")
			if rec.Code != tt.want || !strings.Contains(rec.Body.String(), `"`+tt.reason+`"`) {
				t.Errorf("DELETE %s, API says %s: %d %s", path, tt.body, rec.Code, rec.Body)
			}
		}
	}
}

func TestConnectionsAreToldToVisitorsToo(t *testing.T) {
	h, got := historyAPI(t, 200, `{"connections":[
		{"id":"grafana","name":"Grafana","description":"Yours.","status":"on","access":"read","tools":[{"name":"x","does":"Read log lines"},{"name":"y","does":""}]},
		{"id":"z","name":"Z","status":"hacked"}]}`, nil)
	rec := request(h, http.MethodGet, "/connections", "")
	want := `{"connections":[{"id":"grafana","name":"Grafana","description":"Yours.","status":"on","access":"read","does":["Read log lines"]}]}`
	if rec.Code != 200 || strings.TrimSpace(rec.Body.String()) != want {
		t.Errorf("%d %s", rec.Code, rec.Body)
	}
	if (*got)[0] != "GET /assistant/connections" {
		t.Errorf("asked %q: no person is named", *got)
	}
}

func TestAskGoesOnInAConversation(t *testing.T) {
	srv, got := api(t, 200, `{"text":"ok","suggestions":[],"chat":"`+aChat+`"}`, nil)
	a := &Asker{URL: srv.URL, TokenPath: tokenFile(t, "tok")}
	post := func(chat string) Answer {
		t.Helper()
		got.body = apiRequest{}
		body, _ := json.Marshal(map[string]string{"question": "hi", "chat": chat})
		rec := httptest.NewRecorder()
		a.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/ask", strings.NewReader(string(body))))
		return decode(t, rec)
	}
	if out := post(aChat); got.body.Chat != aChat || out.Chat != aChat {
		t.Errorf("sent %q, answered %q", got.body.Chat, out.Chat)
	}
	if post("not an id"); got.body.Chat != "" {
		t.Errorf("sent %q", got.body.Chat)
	}
}
