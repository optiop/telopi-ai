package plugin

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

const anAlert = `"fingerprint":"ab12","name":"Slow\u0007","status":"firing","severity":"critical","summary":"s","starts_at":"2026-12-23T10:09:00Z","ends_at":null,"labels":{"service":"checkout"},"annotations":{"secret":"x"}`

func TestAlertsAreTheCallersTenants(t *testing.T) {
	h, got := historyAPI(t, 200, `{"truncated":true,"receiving":true,"investigations":true,"next_month":"2027-01-01T00:00:00Z","alerts":[
		{`+anAlert+`,"not_investigated":null,"finding":{"id":"`+aChat+`","status":"succeeded","confidence":"high","cause":"c","error":"internal","created_at":"2026-12-23T10:10:00Z","finished_at":null}},
		{`+anAlert+`,"not_investigated":"<b>","finding":{"id":"../ask","status":"succeeded"}},
		{"fingerprint":"../x","status":"firing","starts_at":"2026-12-23T10:09:00Z"}]}`, nil)
	rec := request(h, http.MethodGet, "/alerts", "ada@acme.example")
	var out TenantAlerts
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil || rec.Code != 200 {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
	if len(out.Alerts) != 2 || !out.Truncated || !out.Receiving || !out.Investigations || out.NextMonth == nil {
		t.Fatalf("alerts = %+v", out)
	}
	a := out.Alerts[0]
	if a.Name != "Slow" || a.Labels["service"] != "checkout" || a.Finding == nil || a.Finding.Cause != "c" || a.Finding.Confidence != "high" {
		t.Errorf("alert = %+v", a)
	}
	if b := out.Alerts[1]; b.Finding != nil || b.NotInvestigated != "" {
		t.Errorf("a finding without an id, or an unknown reason, was kept: %+v", b)
	}
	if s := rec.Body.String(); strings.Contains(s, "internal") || strings.Contains(s, "annotations") {
		t.Errorf("more than the page needs: %s", s)
	}
	if want := "GET /assistant/alerts ada@acme.example"; len(*got) != 1 || (*got)[0] != want {
		t.Errorf("asked %q, want %q: the login is Grafana's, not the browser's", *got, want)
	}
	if rec.Header().Get("Cache-Control") != "no-store" {
		t.Error("alerts may be cached")
	}
}

func TestAlertsWithoutANextMonth(t *testing.T) {
	h, _ := historyAPI(t, 200, `{"alerts":[],"truncated":false,"receiving":true,"investigations":true,"next_month":null}`, nil)
	if rec := request(h, http.MethodGet, "/alerts", "ada"); rec.Code != 200 || !strings.Contains(rec.Body.String(), `"next_month":null`) {
		t.Errorf("%d %s", rec.Code, rec.Body)
	}
}

// 200 alerts as large as the API keeps them, their text full of what JSON escapes, are a valid list.
func TestAlertsOfTheLargestSize(t *testing.T) {
	summary := strings.Repeat("say \"no\"\n", 16<<10/9)
	one, err := json.Marshal(map[string]any{"fingerprint": "ab12", "name": "Big", "status": "firing", "summary": summary,
		"starts_at": "2026-12-23T10:09:00Z", "labels": map[string]string{"summary": summary},
		"finding": map[string]any{"id": aChat, "status": "succeeded", "cause": strings.Repeat("ü", 600)}})
	if err != nil {
		t.Fatal(err)
	}
	body := `{"alerts":[` + strings.TrimSuffix(strings.Repeat(string(one)+",", maxAlerts), ",") + `]}`
	if len(body) <= maxHistoryBody {
		t.Fatalf("%d bytes prove nothing", len(body))
	}
	h, _ := historyAPI(t, 200, body, nil)
	rec := request(h, http.MethodGet, "/alerts", "ada")
	var out TenantAlerts
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil || rec.Code != 200 || len(out.Alerts) != maxAlerts {
		t.Fatalf("%d, %d alerts, %v", rec.Code, len(out.Alerts), err)
	}
	// The history keeps its own limit.
	h, _ = historyAPI(t, 200, `{"chats":[],"x":"`+strings.Repeat("x", maxHistoryBody)+`"}`, nil)
	if rec := request(h, http.MethodGet, "/chats", "ada"); rec.Code != 502 {
		t.Errorf("a history over its limit: %d", rec.Code)
	}
}

func TestFindingInFull(t *testing.T) {
	h, got := historyAPI(t, 200, `{"id":"`+aChat+`","status":"succeeded","confidence":"none","cause":"c","answer":"## Root cause\nc\td","error":null}`, nil)
	rec := request(h, http.MethodGet, "/findings/"+aChat, "ada")
	var out AlertFinding
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil || out.Answer != "## Root cause\nc    d" || out.Confidence != "none" {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
	if (*got)[0] != "GET /assistant/findings/"+aChat+" ada" {
		t.Errorf("asked %q", *got)
	}
	if rec := request(h, http.MethodGet, "/findings/..%2Falerts", "ada"); rec.Code != 404 || len(*got) != 1 {
		t.Errorf("not an id: %d, asked %q", rec.Code, *got)
	}
}

func TestAlertsRefusals(t *testing.T) {
	for _, tt := range []struct {
		name, login string
		status      int
		body        string
		want        int
		reason      string
	}{
		{"a visitor", "", 200, `{}`, 403, "not-a-member"},
		{"not a member", "ada", 403, `{"reason":"not-a-member"}`, 403, "not-a-member"},
		{"an organization that is not active", "ada", 403, `{"code":"forbidden"}`, 502, "assistant-failed"},
		{"an API without the route", "ada", 404, "404 page not found", 404, "not-found"},
		{"too many", "ada", 429, `{}`, 429, "rate-limited"},
		{"not set up", "ada", 503, `{"reason":"assistant-not-configured"}`, 503, "assistant-not-configured"},
	} {
		h, got := historyAPI(t, tt.status, tt.body, nil)
		for _, path := range []string{"/alerts", "/findings/" + aChat} {
			rec := request(h, http.MethodGet, path, tt.login)
			if rec.Code != tt.want || !strings.Contains(rec.Body.String(), `"`+tt.reason+`"`) {
				t.Errorf("%s, %s: %d %s", tt.name, path, rec.Code, rec.Body)
			}
		}
		if tt.login == "" && len(*got) != 0 {
			t.Errorf("%s: asked %q", tt.name, *got)
		}
	}
}
