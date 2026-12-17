# Sakan API

Backend for **Sakan**, a bilingual (English / Arabic) Dubai rental marketplace. Tenants search
listings with a natural-language query ("furnished 1BR in Marina near metro under 120k"), book viewings
and chat with agents in real time. Agents manage listings, leads and viewings; admins moderate.

The frontend lives in its own repo:
**[property-rental-platform-fe](https://github.com/vaseem148/property-rental-platform-fe)** (Next.js).

> Screenshots: see the frontend README (`docs/screenshots/`).

## Highlights

- **AI natural-language search** with Claude structured output, plus a deterministic rules parser that
  answers when Claude is unavailable, refuses, times out or has no credentials. A circuit breaker stops
  calling the API for 10 minutes after an authentication failure.
- **Auth done properly**: 15-minute JWT access tokens, 7-day refresh tokens in an httpOnly cookie,
  rotation on every refresh, SHA-256 hashed at rest, and reuse detection that revokes the whole token family.
- **Viewing workflow as a state machine** (request, approve, decline, propose another time, accept,
  cancel) with a full event history.
- **Real-time chat** over Socket.io with JWT handshake auth, typing indicators and unread counts.
- **Runs anywhere**: PostgreSQL when `DATABASE_URL` is set (Neon in production), otherwise an embedded
  PGlite database on disk. Migrations run on startup and demo data seeds itself.
- 76 Jest tests (unit + supertest/socket.io e2e), Swagger docs, Docker, GitHub Actions CI.

## Tech stack

| Concern    | Choice                                                                |
| ---------- | --------------------------------------------------------------------- |
| Framework  | NestJS 12, TypeScript (strict)                                        |
| Database   | PostgreSQL (node-postgres) or PGlite, Drizzle ORM + drizzle-kit       |
| Auth       | JWT access token + rotating refresh cookie, bcryptjs, role guards     |
| Validation | class-validator DTOs with a global `ValidationPipe`, zod for env + AI |
| AI         | `@anthropic-ai/sdk`, model `claude-opus-5-5`, Zod structured output   |
| Real time  | Socket.io gateway (`/chat` namespace)                                 |
| Uploads    | Multer to local disk behind a `FileStorage` interface                 |
| Security   | helmet, CORS allow-list, `@nestjs/throttler` rate limits              |
| Docs       | Swagger UI at `/api/docs`                                             |
| Tests      | Jest, supertest, socket.io-client                                     |
| Tooling    | ESLint (typescript-eslint, type-aware), Prettier, pnpm                |

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    W[Next.js app<br/>sakan-web]
  end
  W -- "/api/* (rewrite, same origin)" --> API
  W -- "Socket.io /chat<br/>auth: { token }" --> GW

  subgraph API[NestJS API]
    direction TB
    G[Guards: throttler, JWT, roles] --> C[Controllers]
    C --> S[Feature services]
    GW[Chat gateway] --> S
    S --> AI[AiSearchService]
    AI -->|structured output| CL[(Claude API)]
    AI -->|fallback| RP[Rules parser]
    S --> FS[FileStorage<br/>local disk]
  end

  S --> DB[(PostgreSQL / PGlite<br/>Drizzle ORM)]
```

Feature modules live in `src/modules/*` (auth, users, listings, ai-search, viewings, chat, favourites,
saved-searches, uploads, analytics, admin, health). Cross-cutting pieces (guards, decorators, the error
filter, domain constants) live in `src/common`.

Every error has the same shape:

```json
{
  "statusCode": 400,
  "error": "Bad Request",
  "message": "Validation failed",
  "details": ["email must be an email"],
  "path": "/api/auth/register",
  "timestamp": "..."
}
```

## Data model

```mermaid
erDiagram
  users ||--o{ refresh_tokens : has
  users ||--o{ listings : "lists (agent)"
  users ||--o{ favourites : saves
  users ||--o{ saved_searches : keeps
  listings ||--o{ favourites : ""
  listings ||--o{ listing_views : "daily views"
  listings ||--o{ viewings : ""
  users ||--o{ viewings : "tenant / agent"
  viewings ||--o{ viewing_events : history
  listings ||--o{ conversations : ""
  users ||--o{ conversations : "tenant / agent"
  conversations ||--o{ messages : ""

  users { uuid id PK; varchar email UK; text password_hash; user_role role; varchar agency_name; boolean is_active }
  refresh_tokens { uuid id PK; uuid user_id FK; varchar token_hash UK; uuid family_id; timestamp expires_at; timestamp revoked_at; uuid replaced_by_id }
  listings { uuid id PK; uuid agent_id FK; varchar title_en; varchar title_ar; property_type type; int bedrooms; int annual_rent; int cheques; varchar area; double lat; double lng; varchar metro_station; int metro_distance_m; listing_status status; int view_count }
  listing_views { uuid listing_id FK; date day; int views }
  favourites { uuid user_id FK; uuid listing_id FK }
  saved_searches { uuid id PK; uuid user_id FK; varchar name; jsonb filters }
  viewings { uuid id PK; uuid listing_id FK; uuid tenant_id FK; uuid agent_id FK; viewing_status status; timestamp scheduled_at; timestamp proposed_at }
  viewing_events { uuid id PK; uuid viewing_id FK; uuid actor_id FK; viewing_status status; timestamp scheduled_at; text note }
  conversations { uuid id PK; uuid listing_id FK; uuid tenant_id FK; uuid agent_id FK; timestamp last_message_at }
  messages { uuid id PK; uuid conversation_id FK; uuid sender_id FK; text body; timestamp read_at }
```

Conversations are unique per (tenant, listing). Bedrooms `0` means studio. Rent is stored as an annual
AED amount with the number of cheques (1, 2, 4, 6 or 12); the per-cheque amount is derived.

## Quick start

Requires Node 22.12+ and pnpm 11 (`npm i -g pnpm` or `corepack enable`).

```bash
pnpm install
pnpm dev          # http://localhost:4000/api, docs at http://localhost:4000/api/docs
```

No `.env` and no database needed: the API creates a PGlite database in `.pglite-data/`, runs the
migrations and seeds 40 listings across 10 Dubai communities. Copy `.env.example` to `.env` to change
anything.

Then start the frontend ([property-rental-platform-fe](https://github.com/vaseem148/property-rental-platform-fe))
with `pnpm dev` and open http://localhost:3000.

### Demo accounts

All use the password `Demo@123`.

| Role   | Email                    | Notes                                      |
| ------ | ------------------------ | ------------------------------------------ |
| Tenant | tenant@sakan.demo        | Layla Mansour: favourites, viewings, chats |
| Agent  | agent@sakan.demo         | Omar Rahimi, Dune & Harbour Realty         |
| Admin  | admin@sakan.demo         | Noura Saeed: moderation and users          |
| Agent  | priya.raman@sakan.demo   | Crescent Key Properties                    |
| Agent  | daniel.okafor@sakan.demo | Palm & Pearl Homes                         |

People and agencies are fictional. Metro station names follow the current RTA names (for example
"Sobha Realty" and "DMCC").

### Scripts

| Script                           | What it does                                              |
| -------------------------------- | --------------------------------------------------------- |
| `pnpm dev`                       | Start with watch mode                                     |
| `pnpm build` / `pnpm start:prod` | Compile to `dist/` and run it                             |
| `pnpm test`                      | Unit + e2e tests (`test:unit`, `test:e2e` for one set)    |
| `pnpm lint` / `pnpm typecheck`   | ESLint (type-aware) / `tsc --noEmit`                      |
| `pnpm format`                    | Prettier                                                  |
| `pnpm db:seed`                   | Seed demo data if the database is empty                   |
| `pnpm db:reset`                  | Drop everything, re-run migrations, seed again            |
| `pnpm db:generate`               | Generate a migration after changing `src/database/schema` |

## Environment variables

All optional for local development (see `.env.example`).

| Variable                      | Default                 | Purpose                                                                       |
| ----------------------------- | ----------------------- | ----------------------------------------------------------------------------- |
| `PORT`                        | `4000`                  | HTTP port                                                                     |
| `WEB_ORIGIN`                  | `http://localhost:3000` | Comma-separated origins allowed by CORS and Socket.io                         |
| `TRUST_PROXY`                 | `false`                 | `true` behind Render/Railway so rate limits see client IPs                    |
| `DATABASE_URL`                | (empty)                 | PostgreSQL URL (Neon). Empty means PGlite                                     |
| `PGLITE_DATA_DIR`             | `./.pglite-data`        | PGlite folder (`memory://` for an in-memory database)                         |
| `AUTO_SEED`                   | `true`                  | Seed demo data when the database is empty                                     |
| `JWT_ACCESS_SECRET`           | dev value               | 32+ characters. Must be changed in production (enforced)                      |
| `JWT_ACCESS_TTL_SECONDS`      | `900`                   | Access token lifetime                                                         |
| `REFRESH_TOKEN_TTL_DAYS`      | `7`                     | Refresh cookie lifetime                                                       |
| `REFRESH_REUSE_GRACE_SECONDS` | `10`                    | A rotated token replayed this soon is a multi-tab race (plain 401), not theft |
| `COOKIE_SECURE`               | `false`                 | `true` in production (HTTPS)                                                  |
| `COOKIE_SAME_SITE`            | `lax`                   | `lax`, `strict` or `none`                                                     |
| `AI_SEARCH_ENABLED`           | `true`                  | `false` forces the rules parser                                               |
| `AI_SEARCH_MODEL`             | `claude-opus-5-5`       | Claude model used for query extraction                                        |
| `AI_SEARCH_TIMEOUT_MS`        | `5000`                  | Give up on Claude after this long and use the rules parser                    |
| `ANTHROPIC_API_KEY`           | (unset)                 | Optional; see below                                                           |
| `UPLOADS_DIR`                 | `./uploads`             | Where uploaded images are stored                                              |
| `SWAGGER_ENABLED`             | `true`                  | Serve `/api/docs`                                                             |

## AI search

`POST /api/search/ai` with `{ "query": "2BHK near metro in Marina under 180k, furnished" }` returns the
extracted filters, where they came from, and the first page of results:

```json
{
  "query": "2BHK near metro in Marina under 180k, furnished",
  "source": "ai",
  "filters": {
    "area": "dubai-marina",
    "bedrooms": 2,
    "maxPrice": 180000,
    "furnished": true,
    "nearMetro": true
  },
  "results": { "items": [], "total": 0, "page": 1, "pageSize": 12, "totalPages": 0 }
}
```

How it works (`src/modules/ai-search`):

1. `ClaudeFilterExtractor` builds the Anthropic client lazily (zero-argument `new Anthropic()`, inside a
   try/catch) and calls `client.beta.messages.parse` with a Zod schema of nullable filters,
   `output_config: { effort: "low" }`, a 5 second timeout and no retries.
2. The request opts into **server-side refusal fallbacks** (`betas: ["server-side-fallback-2026-07-01"]`,
   `fallbacks: "default"`), so if the model declines, the API itself retries on a fallback model.
3. Anything else falls back to the **rules parser**: missing credentials, an auth error, a timeout, a
   refusal that survives the fallback, unparseable output, or any other error. The response then has
   `"source": "rules"` and a `fallbackReason` (`disabled`, `auth`, `circuit_open`, `timeout`,
   `refusal`, `invalid_output`, `error`).
4. After an auth failure the **circuit breaker** skips Claude for 10 minutes, so a missing key costs one
   failed call, not one per search.

The rules parser understands English and Arabic: communities and their nicknames ("Marina", "JVC",
"دبي مارينا"), property types, "studio" / "2BHK" / "3 bed" / "غرفتين", prices ("under 80k", "between
60k and 90k", "7k a month" becomes 84,000 a year), furnished, pets, near metro and sort hints.

### Enabling Claude

Without credentials everything works through the rules parser. To turn Claude on, either:

```bash
ant auth login                 # browser sign-in; the SDK picks up the profile automatically
# or
export ANTHROPIC_API_KEY=...   # or put it in .env
```

Then restart the API. `GET /api/health` shows `aiSearch.circuitOpen`, which is `true` for 10 minutes
after a credentials failure.

## API overview

Interactive docs: **http://localhost:4000/api/docs** (log in with `POST /api/auth/login`, then paste the
`accessToken` into Authorize).

| Area      | Endpoints                                                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Auth      | `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `GET /auth/me`                                                |
| Listings  | `GET /listings` (filters + paging), `/listings/featured`, `/listings/areas`, `/listings/:id`, `/listings/:id/similar`                |
| AI search | `POST /search/ai`                                                                                                                    |
| Viewings  | `POST /viewings`, `GET /viewings`, `GET /viewings/:id`, `POST /viewings/:id/actions`                                                 |
| Chat      | `GET/POST /conversations`, `GET /conversations/unread-count`, `GET/POST /conversations/:id/messages`, `POST /conversations/:id/read` |
| Tenant    | `GET/PUT/DELETE /favourites/:listingId`, `GET /favourites/ids`, `GET/POST/DELETE /saved-searches`                                    |
| Agent     | `/agent/listings` CRUD + `PATCH /agent/listings/:id/status`, `POST /uploads/images`, `GET /agent/analytics?days=30`                  |
| Admin     | `GET /admin/stats`, `GET /admin/listings?status=pending`, `POST /admin/listings/:id/approve`, `/reject`, `GET/PATCH /admin/users`    |
| Health    | `GET /health`                                                                                                                        |

Socket.io namespace `/chat` (connect with `auth: { token: accessToken }`): client events
`conversation:join`, `conversation:leave`, `message:send`, `typing`, `conversation:read`, each answered
with an ack `{ ok, data?, error? }`; server events `message:new`, `typing`, `conversation:read`.

## Testing

```bash
pnpm test        # 11 suites, 76 tests
```

- **Unit**: rules parser (English, Arabic, prices), AI service with a mocked Anthropic client (success,
  refusal, timeout, invalid output, auth failure and the 10-minute breaker), circuit breaker, viewing
  state machine, image signature sniffing, auth service (refresh rotation and reuse detection on an
  in-memory database).
- **E2E** (supertest against the real `AppModule`, in-memory PGlite, seeded per file): auth and
  cookies, search filters and AI search fallback, the full viewing flow, chat over a real Socket.io
  connection, and agent listing to admin approval with image uploads.

Tests never call the Anthropic API: AI search is disabled in the test environment and the unit tests use
a mocked client.

Nest 12 ships as ESM only; Jest runs it through a small transformer (`test/esm-to-cjs.transformer.js`)
and Node's `--experimental-vm-modules`, which the `test` scripts pass for you.

## Docker

```bash
docker compose up --build    # PostgreSQL 17 + API on http://localhost:4000
```

The image is a multi-stage Node 22 Alpine build that runs as the `node` user and applies migrations on
start. CI (`.github/workflows/ci.yml`) runs format check, lint, typecheck, tests and build, then builds
the Docker image.

## Deploy

**Database: Neon.** Create a project and copy the pooled connection string
(`postgresql://...neon.tech/neondb?sslmode=require`).

**API: Render (one click).** Render dashboard > New > Blueprint > this repo. [`render.yaml`](render.yaml)
sets the build and start commands, the health check and production flags, and generates
`JWT_ACCESS_SECRET`; you paste `DATABASE_URL`. Once the web app is live, add `WEB_ORIGIN` (the
Vercel URL) in the service's Environment tab.

**API: manual setup** on Render (Web Service) or **Railway**:

| Setting       | Value                                                                                                                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Build command | `pnpm install --frozen-lockfile && pnpm build`                                                                                                                                                                      |
| Start command | `pnpm start:prod`                                                                                                                                                                                                   |
| Health check  | `/api/health`                                                                                                                                                                                                       |
| Environment   | `NODE_ENV=production`, `DATABASE_URL=<neon url>`, `JWT_ACCESS_SECRET=<openssl rand -base64 48>`, `WEB_ORIGIN=https://<your-app>.vercel.app`, `TRUST_PROXY=true`, `COOKIE_SECURE=true`, optional `ANTHROPIC_API_KEY` |

Or deploy the Dockerfile directly (both platforms detect it).

The web app proxies `/api/*` through its own origin, so the refresh cookie stays first-party and
`COOKIE_SAME_SITE=lax` works. Socket.io connects to the API directly with the access token, which is
why `WEB_ORIGIN` must list the Vercel URL. Uploaded images live on local disk; on a PaaS without a
persistent disk, swap `LocalDiskStorage` for an S3/R2 implementation of `FileStorage`.

## Interview talking points

- **Refresh token rotation with reuse detection.** Each refresh returns a new token and marks the old one
  replaced. Presenting an already-rotated token means it was copied, so the whole family is revoked and
  both parties must log in again. Tokens are stored as SHA-256 hashes, and the rotation uses a
  conditional update so two parallel refreshes cannot both succeed. A replay within 10 seconds is
  treated as two tabs racing (plain 401, the loser retries with the new cookie) rather than theft.
- **AI with a safety net.** Claude handles messy phrasing; the rules parser guarantees an answer. Server-side
  refusal fallback, a 5 s timeout, no retries and a circuit breaker keep search fast and cheap when
  things go wrong, and the response says which path answered.
- **PGlite vs PostgreSQL.** The same Drizzle schema and SQL migrations run on both. PGlite (Postgres
  compiled to WASM) gives a zero-setup clone-and-run experience and fast isolated e2e tests; production
  uses Neon through node-postgres.
- **Socket authentication.** The browser cannot attach httpOnly cookies cross-origin to a WebSocket on
  another domain, so sockets authenticate with the short-lived access token in the handshake; the
  gateway verifies it in namespace middleware and checks conversation membership on join.
- **Workflow as data.** Viewing transitions are one table (`viewing-state-machine.ts`) that drives both
  validation and the buttons the UI shows (`actions` in every viewing response).
- **RTL and bilingual data.** Listings carry English and Arabic titles and descriptions; the frontend
  switches layout direction with `dir="rtl"` and logical CSS properties.

## Project layout

```
src/
  main.ts, app.module.ts, app.setup.ts   bootstrap and the shared HTTP pipeline
  adapters/                              Socket.io adapter with CORS
  common/                                guards, decorators, error filter, DTO helpers, domain constants
  config/                                zod-validated environment
  database/                              Drizzle schema, connection (pg or PGlite), seed data, CLI
  modules/                               one folder per feature
drizzle/                                 SQL migrations
test/                                    e2e specs and helpers
```

## License

MIT
