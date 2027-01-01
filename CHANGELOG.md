# Changelog

## 0.8.0 (unreleased)

Alerts with what Telopi AI found (PLT-318):

- **Alerts and findings**, a new page in the menu, lists the alerts of the last 30 days with
  what Telopi AI found out about each, or why it did not look. One alert opens with the whole
  finding: the likely cause, how sure it is, what it saw and what to do.
- One alert leads to its service on the Services dashboard at the time it fired, and to the chat with
  a question about it filled in. Nothing is sent until you press Send (PLT-420).
- The page only reads. Opening it starts no investigation and takes no AI units.
- It needs a platform release with optiop/gaas#1451, and what 0.7.0 needs. Give a Grafana this
  version only after both: until then the pages say they are not ready.

## 0.7.0 (unreleased)

Connect your systems from Grafana (PLT-382):

- **Connect**, a new page in the menu, shows how to connect a Linux server, a Kubernetes
  cluster, Docker or one of the integrations, what is connected, and your ingest keys.
- The start of an empty chat leads there, no longer to telopi.com.
- Making or changing a key opens a page at telopi.com to confirm it. A password is never
  shown in Grafana.
- It needs a platform release with Connect in Grafana switched on (`CONNECT_IN_GRAFANA` in
  optiop/gaas). Give a Grafana this version only after that: the menu entry comes with the
  version, and until the switch is on the page says it is not ready.

## 0.6.1 (unreleased)

For visitors of Telopi's live demo, who have no login (PLT-332):

- The empty chat says that it is a live demo and offers the same questions as the demo's first
  screen, no longer the customers' ones about their bill and plan. English and German.
- It reads them from the demo's `/start/questions.json`. A Grafana open to visitors without that
  file shows no examples. Nothing changes for anybody with a login.

## 0.6.0 (2026-12-23)

Earlier conversations, and what Telopi AI can see (PLT-354,
[#17](https://github.com/optiop/telopi-ai/pull/17)).

- **History**, a button on the Chat page, opens your own earlier conversations:
  read one again, go on asking in it, or delete one or all of them. It shows only
  where Telopi keeps a history for you, which is nowhere yet: it needs the
  platform release with optiop/gaas#1377 and `ASSISTANT_HISTORY_DAYS` set.
- **What it can see**, a new page under Chat, lists what Telopi AI may look at in
  your Grafana.
- Each question shows when it was asked, and the page says so when AI is off for
  your organization.
- When the day's questions are used up, the answer says so, instead of "You asked
  many questions in a short time".
- Both pages are in Grafana's menu under Telopi AI.

Help for a new customer (PLT-379,
[#18](https://github.com/optiop/telopi-ai/pull/18)):

- While nothing sends to a Grafana, the Chat page says under its question box how to
  start: with a website, a server, a cluster or Docker. It changes by itself when the
  first data arrives, and then says what Telopi found and what is broken.
- After a day, or with "Hide this", it is the normal chat. A Grafana that already has
  data never shows any of this, and nothing in it is changed.

## 0.5.0 (2026-12-21)

Telopi AI writes real answers (PLT-346,
[#15](https://github.com/optiop/telopi-ai/pull/15)).

- It waits up to 50 seconds for an answer, because Telopi's API now reads this
  Grafana's live data before it answers, and shows up to 1,500 characters
  with their line breaks.
- Visitors without a login may ask 10 questions a minute together, not 3; a
  person with a login still 3.

## 0.4.1 (unreleased)

- The app has its own logo, a chat bubble with a spark, in place of the one it
  shared with Telopi's other apps (PLT-345).

## 0.4.0 (unreleased)

Usage is its own plugin; this one is only Telopi AI (PLT-343).

- The repository is renamed from `telopi-app` to `telopi-ai` (Go module
  `github.com/optiop/telopi-ai`). The plugin ID stays `optiop-telopi-app`, so
  chat links, the backend route and the tenant installs keep working.
- The Usage page moved to `optiop-telopiusage-app` (optiop/telopi-usage).
  `/a/optiop-telopi-app/usage` and `/cardinality` now redirect there, and the
  chat's "Usage" answer card links there. Install both plugins to keep Usage.

## 0.3.0 (2026-12-11)

Telopi AI: a Claude-like chat and a plain-words Usage page (PLT-331).

- The app is called "Telopi AI" in Grafana's menu (`plugin.json` name,
  description and keywords; Grafana must be restarted to pick it up).
- **Chat** replaces Home and is the default page: only a chat box like
  Claude's, a greeting with example questions when empty, a thread of questions
  and answers with link cards, "Thinking…" while waiting, a growing input
  (Enter sends, Shift+Enter is a new line), a round send button, "New chat",
  and the note "Telopi AI does not remember earlier questions and can make
  mistakes. Please check important answers." (the wait after each answer shows
  on a line of its own). When an answer arrives, its question scrolls to the
  top so the answer reads from its start; an answer that arrives after "New
  chat" is dropped and does not pause the new chat. The cards and dashboard lists are gone.
  The ask flow is unchanged: the backend call, the keyword fallback, the
  cooldown and the 429 handling, plain text only. Each question is still
  answered on its own.
- **Usage** replaces Cardinality: same numbers, plain words ("What costs you
  the most", data streams, measurements, tags, "How many different ones",
  "Share of the total", a one-line hint on what a measurement and a tag are).
  Errors show fixed plain words; the technical detail goes to the browser
  console. The stop-sending tooltip says "Data rules", as the chat does.
- Old links keep working: `/home` goes to Chat and `/cardinality` to Usage; the
  API's `cardinality` destination opens Usage.
- Every word the app shows is plain, everyday language: the keyword answers,
  errors, the off-topic answer (shown as `OFF_TOPIC_PLAIN`) and the wait notes
  ("42 seconds"). `CLAUDE.md`, `AGENTS.md` and `GEMINI.md` make this a hard rule.

## 0.2.0 (unreleased)

"Ask Telopi" answers with Claude through Telopi's API (PLT-319, [#8](https://github.com/optiop/telopi-app/pull/8)).

- The plugin has a Go backend (`gpx_telopi_app`, Linux amd64 and arm64) with one
  resource route, `POST /ask`. It sends the question (at most 300 characters) and
  the user's login to Telopi's API (`http://api.telopi.svc.cluster.local:8093/assistant/ask`,
  or `TELOPI_ASSISTANT_URL`), with the Grafana pod's projected ServiceAccount
  token from `/var/run/secrets/telopi-assistant/token`, read on every call. No
  token file: 503 at once. 10 s timeout. It keeps only destinations the Home
  page knows and passes 403 (AI not enabled), 429 and 503 through.
- Home shows "Thinking…", then the model's short answer as plain text and its
  suggestions, filtered as before (no RUM link without the RUM app, no new
  dashboard for a Viewer). On anything but a usable 200 it falls back to the
  keyword answers, without text.
- The box is protected (PLT-319, [#8](https://github.com/optiop/telopi-app/pull/8)):
  the backend answers `400` for a question without letters and allows 3
  questions a minute per Grafana user (anonymous visitors share one bucket; one
  limit across orgs, kept when the plugin's settings are saved),
  answering `429` with `Retry-After` at once, without calling the API. It
  forwards only the question and the login, and never the API's error bodies.
  The page disables the input and Ask button while a question is in flight,
  keeps the button off for 5 seconds after each answer (with a countdown),
  limits the input to 300 characters with a counter, says "Too many questions,
  try again in N s" with the keyword answers on `429` (60 s, with the button
  off as long, when the wait is unknown), and shows the API's
  fixed off-topic answer alone, without suggestions.
- The release zip now holds the backend binaries; a Grafana must allow the
  unsigned backend plugin to load it.

## 0.1.0 (2026-12-10)

First version: Telopi inside the customer's Grafana (PLT-199, PLT-319).

- **Home** (the app's default page): an "Ask Telopi" box that matches a question
  to the right place (Explore metrics, logs or traces; the Kubernetes, Machines
  and Uptime dashboards; alerting; a new dashboard; Cardinality; Real User
  Monitoring) and finds dashboards by title. Questions about billing, plan,
  keys, members or connecting sources point to the Telopi panel. Below it:
  cards for daily work, the tenant's dashboards, and a link to the Telopi panel.
  The box matches keywords; it does not call a language model yet.
- **Cardinality**: the tenant's active series, the metrics with the most series
  and their share, the labels behind each metric, and the labels with the most
  distinct values, from Mimir's cardinality API through the Grafana's own Mimir
  data source. "Explore" opens a metric in Explore; "Drop…" opens the Telopi
  panel's Data policy, where owners and admins set drop rules.
