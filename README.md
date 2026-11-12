# Spectres Web Client

Web client for the Spectres AI personal assistant. A static single-page
application that chats with the Spectres Runtime Master Agent over the AG-UI
protocol, with streaming replies and visible tool calls.

## Prerequisites

- Node.js 24 LTS (any `>=20.19` works; `.nvmrc` pins 24 for fnm/nvm users)
- [Spectres Runtime](../Spectres-Runtime) running on `localhost:7777` with:
  - the AG-UI endpoint exposed (`POST /agui`)
  - `CORS_ALLOWED_ORIGINS` including this app's origin
  (dev default: `http://localhost:3000`)
  - a configured LLM provider (see the Runtime README)
- The Logto IdP running on `http://localhost:3001` (in the Runtime repo:
  `docker compose up -d`; see Runtime ADR 0009). All Runtime endpoints except
  `/health` require a Bearer JWT, so the app signs the user in via Logto
  before any Runtime call.

## Configuration

The agent endpoint and the Logto connection are set via Vite environment
variables. Copy `.env.example` to `.env` to override the defaults:

```bash
cp .env.example .env
```

| Variable | Default | Description |
|----------|---------|-------------|
| `VITE_AGENT_ENDPOINT` | `http://localhost:7777/agui` | AG-UI endpoint of the Runtime |
| `VITE_LOGTO_ENDPOINT` | `http://localhost:3001` | Base URL of the Logto IdP (OIDC issuer: `<endpoint>/oidc`) |
| `VITE_LOGTO_APP_ID` | `20vb1euxbpw6m8nqdgkxs` | App ID of this SPA registered in the Logto Console |
| `VITE_LOGTO_API_RESOURCE` | `https://spectres.runtime/api` | API resource indicator; the Runtime only accepts JWT access tokens issued for this audience |
| `VITE_LOGTO_ADMIN_ENDPOINT` | `http://localhost:3002` | Logto Console linked from the admin console for account, role, and assignment management |

This is the only configuration mechanism, in development and production
alike. No API keys or secrets are needed anywhere in this app — the Logto
App ID is a public client identifier, and tokens live only inside the Logto
SDK.

## Role-specific experiences

The app decodes the Runtime API access token's `scopes` claim to choose the
product surface. Users with `agent_os:admin` see only the management console;
ordinary users see the existing assistant and extensions. This controls
presentation only — the Runtime remains the authorization boundary.

The admin console reads `/info` and manages Runtime directory users through
`/users`. The directory is JIT-provisioned after a user's first valid Runtime
request, so it is not a complete Logto account list. Disabling a directory
user blocks Runtime access immediately but neither suspends the Logto account
nor revokes tokens. Accounts, Logto roles, and assignments remain in Logto
Console.

## Development

```bash
npm install
npm run dev
```

Open http://localhost:3000 and sign in via the Logto page. `/` redirects an
ordinary user to `/chat`, which is an unsent new chat. The first message promotes
it to `/chat/{session_id}`, and reloading that URL restores the same
Runtime-backed conversation. **New chat** returns to `/chat`; no active thread id
is persisted in browser storage.

React Router's Declarative Mode maps every functional page to a canonical path:
`/scheduled-tasks`, `/extensions/{view_id}` (for example `/extensions/etf_grid`),
`/admin`, and `/admin/scheduled-tasks`. Direct links, reloads, and browser history
restore the selected page. Chat stays mounted but hidden while an ordinary
non-chat page is open.

## One-PC MVP run (static build)

```bash
npm run build
npm run preview -- --port 8080
```

Open http://localhost:8080. Note that the Runtime's `CORS_ALLOWED_ORIGINS`
must include the origin you serve the app from (e.g. `http://localhost:8080`).
A production static host must serve `index.html` for `/`, `/chat`,
`/chat/{id}`, `/scheduled-tasks`, `/extensions/{view_id}`, `/admin`,
`/admin/scheduled-tasks`, and `/callback` so direct links and authentication
callbacks work; a plain file server without SPA fallback is not sufficient.

## Quality gates

```bash
npm run lint        # oxlint
npm run typecheck   # tsc -b
npm run build       # production bundle
```

## Troubleshooting

- **Chat shows a connection error**: check that the Runtime is running, that
  `VITE_AGENT_ENDPOINT` points at it, and that its `CORS_ALLOWED_ORIGINS`
  contains this app's exact origin (scheme + host + port).
- **A conversation URL is unavailable after a Runtime reset**: the session no
  longer exists server-side. Use **New chat** or select another conversation.
- **A direct application URL returns the static host's 404 page**: configure its
  SPA fallback to serve `index.html` for every client route listed above.

## Project layout

```text
src/
├── main.tsx            # entry; mounts LogtoProvider, BrowserRouter, and AuthGate
├── app.tsx             # declarative ordinary-user routes, persistent Chat, and AppShell wiring
├── chat-route.ts       # canonical application path constants and builders
├── chat-thread.ts      # ephemeral thread ids and legacy thread-key cleanup
├── nav.ts              # typed sidebar registry (nav, extensions, recent)
├── ag-ui.ts            # HttpAgent wiring (Bearer token per request)
├── auth.ts             # Logto config, JWT claims decoding, and token plumbing
├── admin-api.ts        # Runtime /info and UserDirectory API contracts
├── components/
│   ├── app-shell.tsx   # sidebar frame (shadcn Sidebar primitives)
│   ├── auth-gate.tsx   # loading / login / callback screens + token bridge
│   └── ui/             # vendored shadcn/ui components
├── hooks/
│   └── use-mobile.ts   # vendored shadcn hook (sidebar)
├── lib/
│   ├── runtime-api.ts  # shared Runtime URL, Bearer requests, and API errors
│   └── utils.ts        # cn() class-merge helper
├── pages/
│   ├── admin-page.tsx  # admin-only system overview and directory management
│   └── chat-page.tsx   # chat view: prebuilt chat + route-scoped history restoration
└── index.css           # Tailwind entry + shadcn Neutral tokens (:root/.dark)
```

See [`docs/frontend-architecture.md`](docs/frontend-architecture.md) for the
design and [`AGENTS.md`](AGENTS.md) for project conventions.
