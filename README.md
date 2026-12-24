# Telopi AI for Grafana

Telopi's app for each customer's Grafana: the daily work happens in Grafana, and
billing, plan, keys, members and connecting sources stay in the Telopi panel
(`telopi.com/app`, `stage.telopi.com/app` on stage).

It is a [Grafana Scenes](https://grafana.com/developers/scenes) app plugin,
`optiop-telopi-app`, shown in Grafana's menu as **Telopi AI**. Its pages are:

- **Chat**, the default page (`/a/optiop-telopi-app/chat`; the old `/home`
  redirects there): only a chat box that looks like Claude's. Empty, it greets
  ("How can I help you today?") with example questions as chips; once used, it
  shows the thread (the user's messages right-aligned in a bubble, Telopi AI's
  answers left-aligned as plain text with its suggestions as link cards), a
  "Thinking…" indicator, and a growing input at the bottom (Enter sends,
  Shift+Enter is a new line). `ask()` in `src/pages/Chat/assistant.ts` posts
  each question to the plugin's backend (`POST /ask`), which asks Claude through
  Telopi's API; on anything but a 200 the page falls back to the keyword rules in
  the same file. Either way it only offers the destinations listed there. The API
  answers each question on its own, and nothing claims the assistant remembers
  earlier messages. "New chat" empties the thread. **History** opens the person's
  own earlier conversations in a side panel (`HistoryPanel.tsx`), to open, go on
  asking in, or delete one or all of. The button is there only where Telopi's API
  keeps a history for this person: not when it is switched off
  (`ASSISTANT_HISTORY_DAYS` in optiop/gaas, ADR-0094), not for a visitor or an
  account made inside Grafana, and not in a Grafana without Telopi.
  While the customer's Grafana is new, the start content stands under the question
  box (below, "A new customer's Grafana").
- **Alerts and findings** (`/a/optiop-telopi-app/alerts`): this Grafana's alerts with what
  Telopi AI found about each (below).
- **What it can see** (`/a/optiop-telopi-app/what-it-can-see`): what Telopi AI may
  look at and do in this Grafana, in the words Telopi's API gives. In a Grafana
  without Telopi it says "Not available".
- **Connect** (`/a/optiop-telopi-app/connect`): how to send data here (below).

### Connect

`src/pages/Connect/` (PLT-382, ADR-0101 in optiop/gaas; design: page "PLT-382" in Figma)
has three tabs: **Add a system** (a Linux server, a Kubernetes cluster, Docker, and what is
connected), **Integrations** and **Ingest keys**. The page at Telopi sends people back to
`/a/optiop-telopi-app/connect`, so that path must stay.

It shows what Telopi's API gives and changes nothing itself. A button that makes,
replaces, switches off, switches on or deletes a key asks the API for a link and opens it
in a new tab: a page at telopi.com where the person signs in and confirms. The password,
and the command with it, are shown only there. Which buttons a person sees follows their
role in Grafana; whether they may is decided at Telopi. "Connected", and "Data arrives" on
the steps, are read from Mimir in the browser with the person's own rights. Where the API
has Connect switched off, the page says so and links to Connect at Telopi.

### Alerts and findings

`src/pages/Alerts/` (PLT-318, ADR-0092 in optiop/gaas; design: page "PLT-318 Alerts and
findings" in Figma) lists what fires now and what fired in the last 30 days. Each alert has
its own address, `/alerts/<fingerprint>-<start in seconds>`, with the whole finding.

- Only members of the organization who came in through Telopi's sign-in see it; Telopi's API
  decides that.
- It only reads, so it takes no AI units. What takes one (asking again) is a link to
  Telopi and says so. While the page is seen it reads again every minute, and every 30
  seconds while Telopi AI is looking at an alert.
- A finding is shown as plain text with headings, lists and code (`answer.ts`). Links,
  pictures and HTML in it stay text: a customer's log line can end up in an answer.
- "New ones come on ..." shows only when the API gives a `next_month` for the month the alert
  fired in, so a plan whose AI units do not come again promises none.

### A new customer's Grafana

`src/pages/Chat/start/` (PLT-379; design: page "PLT-379 First ten minutes" in Figma)
replaces the example questions of the empty chat until the Grafana has had data for a
day:

- **nothing connected**: how to start (the customer's website, a server, a cluster,
  Docker, the demo). Editors and viewers read who can connect a system instead. After
  "Show me how" the page waits for that system, and after 15 minutes without data it
  names the two usual reasons;
- **the first data is there**: what Telopi found, up to three broken things (an app that
  keeps crashing with its last log line, an image that cannot be downloaded, a node that
  is not ready, a full disk, a website that is down), as "Telopi found this just now",
  and the way on. It only shows them: no alert or email is sent;
- **data older than a day**, or "Hide this": the normal chat.

`data.ts` finds this out in the browser, with the person's own rights, through the
Mimir, Loki and Tempo data sources: it only reads. Telopi's own numbers (test signal,
uptime checks, what Tempo works out from requests) do not count as the customer's data;
the list must match `services/internal/ingest/ingest.go` in optiop/gaas. The broken
things are those of Telopi's alerts (optiop/telopi-dashboards, `alerts/`) without the
15 minutes an alert waits. When it cannot tell, it shows the normal chat.

`memory.ts` keeps in the browser that a person is done with it, so a Grafana with data
is asked once for each person and browser. Nothing is stored in Grafana.

No page is `defaultNav` in `plugin.json`: Grafana leaves that one out of the menu.
The app's bare path opens Chat (`App.tsx`).

**Usage** has its own plugin since PLT-343: `optiop-telopiusage-app` in
[optiop/telopi-usage](https://github.com/optiop/telopi-usage). This app sends its
old `/usage` and `/cardinality` paths there, and the API's
`{kind: "app", page: "cardinality"}` answer card links there
(`USAGE_URL` in `src/constants.ts`).

Everything the app shows is written in plain, everyday words for managers.

## Backend: Telopi AI answers with Claude

`pkg/plugin/assistant.go` (Go, `grafana-plugin-sdk-go`, built with mage) serves
the resource route `POST /api/plugins/optiop-telopi-app/resources/ask`:

- body `{"question": "..."}`; it sends at most 300 characters and the user's
  login to `http://api.telopi.svc.cluster.local:8093/assistant/ask`
  (`TELOPI_ASSISTANT_URL` overrides it), 50 s timeout, because the API looks things up in this
  Grafana before it answers;
- it authenticates with the Grafana pod's projected ServiceAccount token
  (audience `telopi-assistant`) read from `/var/run/secrets/telopi-assistant/token`
  on every call. The tenant chart mounts it when `grafana.assistant.enabled` is
  true (optiop/gaas); without the file the route answers 503 at once;
- it returns `{"text", "suggestions"}` with plain text (at most 1,500 characters, line breaks kept)
  and at most four suggestions whose destination is one of the kinds in
  `assistant.ts` (routes only `/dashboard/new` and `/alerting/list`); it passes
  403 (`ai-not-enabled`), 429 (with `Retry-After`) and 503 through, and answers
  502 for anything else. The page falls back to keywords on all of them.
- it protects the box before the API is called: a question with no letters is
  `400 no-letters`, and each Grafana user (by login) may ask 3 questions a minute,
  all anonymous visitors together 10 (`pkg/plugin/limiter.go`,
  in process). Over that it answers `429 {"reason":"rate-limited","retryAfter":N}`
  with `Retry-After: N` at once. It forwards only `{question, user}` and never
  the API's error bodies: a 403 reason other than `ai-not-enabled` becomes
  `forbidden`, and a non-numeric `Retry-After` is dropped.

`pkg/plugin/history.go` serves the rest, from the same API with the same token:

- `GET /connect/platforms`, `/connect/integrations`, `/connect/keys` and
  `POST /connect/links`: what the page Connect shows, and a link to the page at Telopi
  that asks for a confirmation. Only an address at telopi.com is passed on
  (`pkg/plugin/connect.go`);
- `GET /chats` (`{chats, days}`), `DELETE /chats`, `GET /chats/{id}` and
  `DELETE /chats/{id}`: the person's own conversations. Who is asking is the login
  Grafana gives the backend, sent as `X-Telopi-User`; nothing the browser sends can
  change it. Links in stored answers pass the same allowlist as new ones. A 404 is
  `no-history` (hide it) or `not-found` (that conversation is gone);
- `GET /alerts` and `GET /findings/{id}`: the page Alerts and findings
  (`pkg/plugin/alerts.go`). `403 not-a-member` for a visitor or somebody who is no member;
  `404` for the list means an API from before the page;
- `GET /connections`: what Telopi AI may look at, for visitors too.

`POST /ask` also takes and returns `chat`, the conversation an answer is kept in.
When a person deletes a conversation while its answer is still on its way, the page
deletes it once more after the answer came. Telopi's API does not keep such an answer
(gaas ADR-0094), so this is only for the moments it cannot see and for an older API.
`src/pages/Chat/deletions.ts` remembers that for as long as the browser tab is open.
Where the history is gone with the page open (the person left the organization, or it was
switched off), opening the list, or opening or deleting a conversation, hides the button and
says "You can no longer see your conversations here". The page says "deleted" only when the
API answered `204`; any other `404` than `no-history` on a deletion is a failure. An API from
before `GET /connections` makes "What it can see" say it is not ready yet.

On the Chat page, nothing can be sent while a question is in flight, and the
send button stays off for 5 seconds after each answer (the note under the box
says "You can ask again in N seconds"; after a 429, the wait, up to a minute; no note when the day's questions are used up,
as the answer says how long).
The input stops at 300 characters and shows a counter from 250. On 429 the
answer says "You asked many questions in a short time. Please try again in N
seconds." with the keyword answers, or, for a wait of more than a minute, "Today's
questions to Telopi AI are used up." The model's text is shown as plain text only
(no HTML, Markdown or links). When the API declines an unrelated question with
its fixed text (`OFF_TOPIC_TEXT` in `assistant.ts`, which must match
optiop/gaas), the chat shows a plain-words version (`OFF_TOPIC_PLAIN`) alone,
without suggestions or dashboards.

Answers come from this Grafana's live data: the API reads it, read only, through
Grafana's MCP server and the model writes the answer (optiop/gaas, ADR-0088,
PLT-346).

Telopi's API decides whether a tenant may use AI (play always; a customer only
after its organization opted in), refuses questions unrelated to Telopi, Grafana
or observability, and has its own limits per user, per tenant and per day.

The Telopi panel's address follows the Grafana's host (`src/telopiPanel.ts`):
a host under `stage.telopi.com` links to stage, anything else to prod.

## Develop

```bash
npm ci
npm run dev        # rebuilds into dist/ on change
npm run server     # Grafana (Telopi's image), Mimir, Loki and Tempo on localhost:3000
npm run typecheck && npm run lint && npm run test:ci
go test ./pkg/...  # or: mage test
mage build:linux build:linuxARM64   # the backend into dist/, after npm run build
```

Locally the backend has no token, so Chat answers by keyword. To try the model
path, point `TELOPI_ASSISTANT_URL` at an API and mount a token file.

## Release

Bump `version` in `package.json`, add its section to `CHANGELOG.md`, merge, then
push the tag `vX.Y.Z`. The _Release_ workflow builds the plugin and publishes
`optiop-telopi-app-X.Y.Z.zip` (frontend and the Linux amd64/arm64 backend) with its SHA-256 as the GitHub release. Telopi's
tenant Grafanas install it from there, pinned by version (optiop/gaas,
`grafana.plugins` in a tenant's values; the Hetzner README, "Grafana plugins").
The repository is public because Grafana's installer cannot send a token.
