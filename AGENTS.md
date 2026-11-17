# AGENTS.md — Spectres Web Client

> Guidance for coding agents. Last updated: 2026-11-17.

## 1. Project Context

Spectres Web Client is the static React/Vite SPA for the Spectres personal AI
assistant. It talks directly to Spectres Runtime; the Runtime and future Edge
services are separate projects.

- **Stack**: React 19, strict TypeScript, Vite, React Router Declarative Mode,
  Tailwind CSS, vendored shadcn/ui, CopilotKit React SDK, `@ag-ui/client`,
  `@logto/react`, and react-i18next.
- **Implemented**: streaming Team Leader chat, generic and Extension tool cards,
  Runtime-backed conversations, scheduled-task management, ETF Grid, Mi Health
  account binding and manual synchronization status, Logto authentication, a
  management-only admin console, and global Extension enablement.
- **Current milestone**: v0.5.4 Mi Health Synchronization Status is `in_progress`.
  See `docs/plan/v0.5.4-mi-health-sync-status.md`.
- **Previous milestone**: v0.5.3 Conversation Presentation is `completed`.
  See `docs/plan/v0.5.3-conversation-presentation.md`.
- **Mi Health acceptance**: v0.5.0 is `completed`; real Logto/Runtime/China-account
  acceptance and owner approval are complete. See
  `docs/plan/v0.5.0-mi-health-account-binding.md`.
- **Not implemented**: Team/Slave transparency, notifications, Mi Health metrics
  or automatic synchronization, independent Edge UI remotes, and automated tests.
- **Source of truth**: `docs/frontend-architecture.md` describes current frontend
  behavior; `docs/plan/` tracks milestones. Runtime's
  `docs/architecture/system-architecture.md` and `docs/adr/` own cross-layer
  behavior and decisions. Update affected documentation when behavior changes.

## 2. Architectural Constraints

- Keep the app a static SPA with no backend-for-frontend, server routes,
  server-side state, API keys, CopilotKit Runtime, or CopilotKit Cloud.
- Use AG-UI over HTTP(S) only for chat. Use authenticated Runtime REST APIs for
  sessions, schedules, administration, and Extensions; do not describe the app
  as AG-UI-only or add framework-private protocols.
- `VITE_AGENT_ENDPOINT` configures AG-UI and supplies the Runtime REST base URL.
  Use the documented `VITE_LOGTO_*` settings for identity. Do not add parallel
  endpoint or request layers.
- Keep business logic, durable product data, agent state, scheduling, and
  authorization in Runtime. Browser state is for presentation; the active chat
  session is selected by URL, and only the i18n language preference is persisted
  by application code.
- Use React Router v7 Declarative Mode for all application pages. `/chat` is the
  new-chat route, `/chat/{session_id}` selects a persisted session, and Scheduled
  Tasks, Extensions, and admin pages have canonical paths. Do not add Data or
  Framework Mode, a custom History API router, or a state-management library.
  Set `BrowserRouter useTransitions={false}` so active streaming work cannot defer
  the visible route after the URL changes. Keep Chat mounted across ordinary view
  switches.
- `agent_os:admin` selects a management-only surface. Admin mode must not mount
  Chat, CopilotKit, an AG-UI agent, or ordinary Extension views, and must make no
  `/agui` requests.
- Runtime is the authorization, ownership, and execution boundary. Client-side
  filtering and confirmation are presentation behavior, not security controls.

## 3. Authentication and State Safety

- Logto owns users, roles, assignments, and tokens. Obtain the Runtime-resource
  Bearer JWT through `@logto/react`; use it for both AG-UI and Runtime REST.
- Decoded JWT `sub` and `scopes` select presentation only. Never derive trusted
  ownership or permissions from browser inputs, and never send owner overrides
  to Runtime APIs.
- Route Runtime REST calls through `runtimeRequest` in `src/lib/runtime-api.ts`.
  Preserve typed errors, abort handling, stale-response protection, and the
  existing 401 reauthentication behavior; do not automatically retry mutations
  or 403 responses.
- Do not persist tokens, roles, Extension states, binding state, credentials, QR
  payloads, challenge ids, account identifiers, Profile data, or health data.
  Never log sensitive responses or commit secrets.
- Render authoritative Runtime results rather than optimistic success. Browser
  abort or view changes must not be described as server-side cancellation.

## 4. Extension Rules

- Keep each built-in Web Extension self-contained under
  `src/extensions/<name>/`, including its manifest, views, API client, types,
  components, and locales. Core code must consume typed contributions rather
  than import Extension internals.
- Use `defineExtension` and the existing extension points for navigation, views,
  locales, and tool cards. The shared Web/Runtime id and i18n namespace are the
  same snake_case value; do not add id conversion or a second registry.
- Retain eager build-time discovery through `import.meta.glob`. Built-in
  Extensions are not dynamic plugins; Module Federation is reserved for future
  independently released Edge UIs.
- Filter navigation, views, and tool-card registration by Runtime's global
  activation catalog. Unknown or disabled contributions stay inactive, while
  Runtime remains the enforcement boundary.
- Match tool cards by stable Runtime tool names through CopilotKit
  `useRenderTool`, with typed parameter schemas and the shared tool-result
  envelope parser. Keep the generic renderer as fallback.
- Put all user-facing copy in locale resources. The UI currently ships English
  only; Extension namespaces equal their manifest ids.
- Mi Health uses the existing Runtime token and built-in registry, with no
  dedicated API resource, token, permission, role, backend service, or remote UI.

## 5. Development Conventions

- Write code, comments, documentation, and commit messages in English. Respond
  to the project owner in Chinese.
- Follow existing naming and structural patterns. Keep strict TypeScript clean,
  avoid `any`, and confirm dependencies in the manifest and lockfile before use.
- Use Vite `VITE_*` configuration documented in `.env.example`; never commit
  secrets or local configuration overrides.
- Upgrade `@ag-ui/client` and CopilotKit together. Keep AG-UI on CopilotKit's
  exact compatible pin and verify one deduped copy with `npm ls @ag-ui/client`.
- Do not reference ADRs, plans, or other documents in code comments or
  docstrings. Check for nested `AGENTS.md` files before working in
  subdirectories.
- Write milestone plans under `docs/plan/` before coding and keep their status
  current. Do not add a test framework unless a milestone introduces one.
- Do not run Git mutations without explicit user permission; ask each time. When
  authorized, use English Conventional Commits with an imperative, lowercase
  subject.

## 6. Commands

```bash
npm ci
npm run dev
npm run lint
npm run typecheck
npm run build
npm run preview
npm ls @ag-ui/client
```

Before finishing a code change, run lint, typecheck, and build, then exercise the
affected UI against a running Runtime and real Logto. Chat changes also require
the real-LLM browser walkthrough. Do not claim unverified behavior works.

## 7. Key Files

- `src/app.tsx` — declarative ordinary-user routes, persistent Chat, and shell wiring
- `src/chat-route.ts` — canonical application path constants and builders
- `src/chat-thread.ts` — ephemeral new-thread ids and legacy thread-key cleanup
- `src/components/route-state.tsx` — localized route recovery and role-unavailable states
- `src/components/auth-gate.tsx` — authentication and mutually exclusive role surfaces
- `src/ag-ui.ts` — authenticated AG-UI HttpAgent wiring
- `src/auth.ts` — Logto configuration, token getter, and presentation claims
- `src/lib/runtime-api.ts` — shared Runtime REST base URL, Bearer requests, and errors
- `src/extensions/types.ts` — built-in Extension contribution contract
- `src/extensions/index.ts` — build-time discovery and activation filtering
- `src/extensions/etf-grid/` — ETF Grid views and chat tool cards
- `src/extensions/mi-health/` — in-memory QR binding, session lifecycle, current-process run status, and durable checkpoint health UI
- `src/pages/scheduled-tasks-page.tsx` — native schedule management UI
- `src/i18n/` — synchronous core and Extension locale registration
- `docs/frontend-architecture.md` — living frontend architecture

## 8. Reference Project

- Spectres Runtime — `../Spectres-Runtime`
  - `AGENTS.md`
  - `docs/architecture/system-architecture.md`
  - `docs/adr/`
