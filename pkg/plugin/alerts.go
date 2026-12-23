package plugin

import (
	"net/http"
	"regexp"
	"strings"
	"time"
)

const (
	maxAlerts    = 200
	maxAlertText = 500   // an alert's summary
	maxCause     = 2000  // one paragraph
	maxAnswer    = 40000 // a whole finding
	maxLabels    = 64
	// maxAlertsBody has room for maxAlerts as large as Telopi's API keeps them: 16 KiB of labels
	// and annotations, of which name, severity and summary are sent a second time, the cause,
	// and as much again for what JSON escapes in them.
	maxAlertsBody = maxAlerts * 80 << 10
)

var (
	// spaces keeps a tab of a log line or a command apart: plain drops it with the other control characters.
	spaces = strings.NewReplacer("\t", "    ")

	fingerprint = regexp.MustCompile(`^[0-9a-f]{1,64}$`)

	findingStatuses = map[string]bool{"queued": true, "running": true, "succeeded": true, "failed": true, "gone": true}
	confidences     = map[string]bool{"high": true, "medium": true, "low": true, "none": true}
	notInvestigated = map[string]bool{"off": true, "recent": true, "under_way": true, "daily_limit": true, "ai_units": true}
)

// AlertFinding is what Telopi AI found about an alert. Answer is only in GET /findings/{finding}.
type AlertFinding struct {
	ID         string     `json:"id"`
	Status     string     `json:"status"`
	Confidence string     `json:"confidence"`
	Cause      string     `json:"cause"`
	Answer     string     `json:"answer,omitempty"`
	CreatedAt  *time.Time `json:"created_at"`
	FinishedAt *time.Time `json:"finished_at"`
}

// TenantAlert is one alert. NotInvestigated is why nobody looked for its cause, or "".
type TenantAlert struct {
	Fingerprint     string            `json:"fingerprint"`
	Name            string            `json:"name"`
	Status          string            `json:"status"`
	Severity        string            `json:"severity"`
	Summary         string            `json:"summary"`
	StartsAt        time.Time         `json:"starts_at"`
	EndsAt          *time.Time        `json:"ends_at"`
	Labels          map[string]string `json:"labels"`
	NotInvestigated string            `json:"not_investigated"`
	Finding         *AlertFinding     `json:"finding"`
}

// TenantAlerts is what GET /alerts returns, those firing first and then newest first.
type TenantAlerts struct {
	Alerts         []TenantAlert `json:"alerts"`
	Truncated      bool          `json:"truncated"`
	Receiving      bool          `json:"receiving"`
	Investigations bool          `json:"investigations"`
	NextMonth      *time.Time    `json:"next_month"`
}

// Alerts is GET /alerts: this Grafana's alerts with what Telopi AI found about each, for a
// member of its organization. It only reads and starts no investigation, so it takes no AI units.
func (h *History) Alerts(w http.ResponseWriter, r *http.Request) {
	var in TenantAlerts
	if !member(w, r) || !h.call(w, r, "/alerts", true, &in) {
		return
	}
	out := in
	out.Alerts = []TenantAlert{}
	for _, a := range in.Alerts {
		if len(out.Alerts) == maxAlerts {
			out.Truncated = true
			break
		}
		if !fingerprint.MatchString(a.Fingerprint) || a.StartsAt.IsZero() || (a.Status != "firing" && a.Status != "resolved") {
			continue
		}
		a.Name = truncate(plain(a.Name), maxLine)
		a.Severity = truncate(plain(a.Severity), maxTitle)
		a.Summary = truncate(plain(a.Summary), maxAlertText)
		a.Labels = labels(a.Labels)
		if !notInvestigated[a.NotInvestigated] {
			a.NotInvestigated = ""
		}
		if a.Finding != nil {
			f, ok := finding(*a.Finding)
			f.Answer = ""
			a.Finding = &f
			if !ok {
				a.Finding = nil
			}
		}
		out.Alerts = append(out.Alerts, a)
	}
	writeJSON(w, http.StatusOK, out)
}

// Finding is GET /findings/{finding}: one of those findings with its whole answer.
func (h *History) Finding(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("finding")
	if !chatID.MatchString(id) {
		writeReason(w, http.StatusNotFound, "not-found")
		return
	}
	var in AlertFinding
	if !member(w, r) || !h.call(w, r, "/findings/"+id, true, &in) {
		return
	}
	out, ok := finding(in)
	if !ok {
		writeReason(w, http.StatusBadGateway, "assistant-bad-answer")
		return
	}
	writeJSON(w, http.StatusOK, out)
}

// finding keeps what the page knows. The texts stay plain: the page never reads them as HTML
// or follows a link in them, as a log line may have ended up in one.
func finding(f AlertFinding) (AlertFinding, bool) {
	if !chatID.MatchString(f.ID) || !findingStatuses[f.Status] {
		return AlertFinding{}, false
	}
	if !confidences[f.Confidence] {
		f.Confidence = ""
	}
	f.Cause = truncate(plain(spaces.Replace(f.Cause)), maxCause)
	f.Answer = truncate(plain(spaces.Replace(f.Answer)), maxAnswer)
	return f, true
}

func labels(in map[string]string) map[string]string {
	out := map[string]string{}
	for k, v := range in {
		if len(out) == maxLabels {
			break
		}
		out[truncate(plain(k), maxTitle)] = truncate(plain(v), maxLine)
	}
	return out
}

// member answers a visitor without a login: only the organization's members see its alerts.
// Whether a person with one is a member, Telopi's API decides.
func member(w http.ResponseWriter, r *http.Request) bool {
	if login(r) != "" {
		return true
	}
	w.Header().Set("Cache-Control", "no-store")
	writeReason(w, http.StatusForbidden, "not-a-member")
	return false
}
