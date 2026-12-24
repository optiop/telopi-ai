package plugin

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/grafana/grafana-plugin-sdk-go/backend"
)

const aLink = "https://stage.telopi.com/app/confirm/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

// connectAPI starts a fake Telopi API that notes each request as "METHOD path user body".
func connectAPI(t *testing.T, status int, body string) (url, token string, got *[]string) {
	t.Helper()
	got = &[]string{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer tok" {
			t.Errorf("Authorization = %q", r.Header.Get("Authorization"))
		}
		in, _ := io.ReadAll(r.Body)
		*got = append(*got, strings.TrimSpace(r.Method+" "+r.URL.Path+" "+r.Header.Get("X-Telopi-User")+" "+string(in)))
		w.Header().Set("Retry-After", "7")
		w.WriteHeader(status)
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(srv.Close)
	return srv.URL + "/assistant/ask", tokenFile(t, "tok"), got
}

// connectAs calls a route as the Grafana user login ("" is a visitor), from a browser that claims to be another.
func connectAs(url, token, method, path, login, body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("X-Telopi-User", "victim@acme.example")
	var pc backend.PluginContext
	if login != "" {
		pc.User = &backend.User{Login: login}
	}
	rec := httptest.NewRecorder()
	routes(url, token).ServeHTTP(rec, req.WithContext(backend.WithPluginContext(context.Background(), pc)))
	return rec
}

func TestConnectReadsAsThePersonGrafanaNames(t *testing.T) {
	url, token, got := connectAPI(t, 200, `{"limit":5}`)
	for _, what := range []string{"platforms", "integrations", "keys"} {
		rec := connectAs(url, token, "GET", "/connect/"+what, "ada@acme.example", "")
		if rec.Code != 200 || strings.TrimSpace(rec.Body.String()) != `{"limit":5}` || rec.Header().Get("Cache-Control") != "no-store" {
			t.Errorf("%s: %d %s %v", what, rec.Code, rec.Body, rec.Header())
		}
		if last := (*got)[len(*got)-1]; last != "GET /assistant/connect/"+what+" ada@acme.example" {
			t.Errorf("asked %q", last)
		}
	}
	// Nothing else of the API's is reachable, and nothing is changed from here.
	n := len(*got)
	for _, r := range [][2]string{{"GET", "/connect/other"}, {"GET", "/connect/links"}, {"DELETE", "/connect/keys"}, {"POST", "/connect/keys"}, {"GET", "/connect/..%2Fchats"}} {
		if rec := connectAs(url, token, r[0], r[1], "ada@acme.example", ""); rec.Code < 400 {
			t.Errorf("%s %s = %d", r[0], r[1], rec.Code)
		}
	}
	if len(*got) != n {
		t.Errorf("asked %q", (*got)[n:])
	}
}

func TestConnectMakesALinkAndGivesOnlyItsAddress(t *testing.T) {
	url, token, got := connectAPI(t, 201, `{"url":"`+aLink+`","expires_at":"2026-12-23T13:00:00Z","password":"never"}`)
	rec := connectAs(url, token, "POST", "/connect/links", "ada@acme.example", `{"action":"key_create","name":"web-1","platform":"linux","user":"victim"}`)
	if rec.Code != 201 || strings.TrimSpace(rec.Body.String()) != `{"url":"`+aLink+`"}` {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
	if want := `POST /assistant/connect/links ada@acme.example {"action":"key_create","name":"web-1","platform":"linux"}`; (*got)[0] != want {
		t.Errorf("asked %q, want %q", (*got)[0], want)
	}
	if rec := connectAs(url, token, "POST", "/connect/links", "ada@acme.example", "no JSON"); rec.Code != 400 || len(*got) != 1 {
		t.Errorf("no JSON: %d, asked %q", rec.Code, *got)
	}
}

func TestConnectOpensOnlyThePageAtTelopi(t *testing.T) {
	path := strings.TrimPrefix(aLink, "https://stage.telopi.com")
	for _, bad := range []string{
		"javascript:alert(1)//" + path, "http://telopi.com" + path, "https://telopi.com.evil.example" + path,
		"https://eviltelopi.com" + path, "https://evil.example/" + aLink, "https://a@evil.example" + path, aLink + "?next=x", "https://telopi.com/app/keys", "",
	} {
		body, _ := json.Marshal(map[string]string{"url": bad})
		url, token, _ := connectAPI(t, 201, string(body))
		if rec := connectAs(url, token, "POST", "/connect/links", "ada", `{"action":"key_create"}`); rec.Code != 502 || strings.Contains(rec.Body.String(), "confirm") {
			t.Errorf("%q: %d %s", bad, rec.Code, rec.Body)
		}
	}
}

func TestConnectIsNobodysWithoutALoginOrAToken(t *testing.T) {
	url, token, got := connectAPI(t, 200, `{}`)
	if rec := connectAs(url, token, "GET", "/connect/keys", "", ""); rec.Code != 403 || !strings.Contains(rec.Body.String(), `"not-a-member"`) {
		t.Errorf("a visitor: %d %s", rec.Code, rec.Body)
	}
	if rec := connectAs(url, filepath.Join(t.TempDir(), "missing"), "GET", "/connect/keys", "ada", ""); rec.Code != 404 || !strings.Contains(rec.Body.String(), `"connect-off"`) {
		t.Errorf("no token: %d %s", rec.Code, rec.Body)
	}
	if len(*got) != 0 {
		t.Errorf("asked %q", *got)
	}
}

func TestConnectAnswersWithItsOwnReasons(t *testing.T) {
	for _, tt := range []struct {
		name   string
		status int
		body   string
		want   int
		reason string
	}{
		{"switched off", 404, `{"reason":"connect-off"}`, 404, "connect-off"},
		{"an API without the route", 404, "404 page not found", 404, "connect-off"},
		{"a key that is gone", 404, `{"code":"NOT_FOUND","detail":"secret text"}`, 404, "gone"},
		{"no member", 403, `{"reason":"not-a-member"}`, 403, "not-a-member"},
		{"a name that is not valid", 422, `{"detail":"secret text"}`, 400, "not-valid"},
		{"too often", 429, "", 429, "rate-limited"},
		{"an API without a cluster", 501, "secret text", 404, "connect-off"},
		{"the API down", 503, "secret text", 502, "failed"},
		{"a refused token", 401, "secret text", 502, "failed"},
		{"no JSON", 200, "secret text", 502, "bad-answer"},
	} {
		url, token, _ := connectAPI(t, tt.status, tt.body)
		rec := connectAs(url, token, "GET", "/connect/keys", "ada", "")
		if rec.Code != tt.want || !strings.Contains(rec.Body.String(), `"`+tt.reason+`"`) || strings.Contains(rec.Body.String(), "secret") {
			t.Errorf("%s: %d %s, want %d %s", tt.name, rec.Code, rec.Body, tt.want, tt.reason)
		}
	}
}
