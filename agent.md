# Agent Ground Rules — CampusNav (Orbit)

These rules are mandatory for every AI agent and contributor working in this repository. Violating any rule below is grounds to reject the change.

---

## 1. No Static or Mock Data

- **Never hardcode fake domain data** in components, views, or services: no demo locations, fake reviews, placeholder ratings, dummy alerts, fabricated stats, hardcoded SVG routes, or fake "Trusted by University A/B/C" social proof.
- **Never simulate authentication or API calls** with `setTimeout`, `Math.random()`, or hardcoded `isAuthenticated = true` flags.
- **Never add silent mock fallbacks** (e.g., rendering demo places when an API call fails, returning a "Demo Student" profile from `localStorage`, or storing plaintext passwords in `localStorage` for an "offline mode").
- **Render honest UI states**: when data is loading, show a loading state; when a query returns no rows, show an empty state; when a request fails, show a real error state with a retry option.
- **Never invent fields the backend does not return.** If the UI needs fields like `rating`, `review_count`, `capacity`, `accessibility`, `opening_hours`, or `alerts`, add them to the Django models, migrations, and serializers first.

---

## 2. Git Workflow, Micro Commits & No Unsolicited Push

- **Commit only in micro commits**:
  - Every commit must be small, atomic, and scoped to a single logical change (e.g., one feature slice, migration, cleanup, doc update, or bug fix).
  - Never bundle unrelated changes into one monolithic commit; stage files selectively (`git add <paths>`) and write clear conventional commit messages (`feat:`, `fix:`, `refactor:`, `chore:`, `docs:`, `test:`).
- **Never run `git push`** (to any branch, remote, or tag) unless the user explicitly tells you to push in the current turn.
- **Never commit secrets or dependencies**:
  - Do not hardcode API keys, OAuth client secrets, or Django `SECRET_KEY` in tracked files. Use environment variables (`VITE_*` in `frontend/`, `python-decouple` / `os.environ` in `backend/`).
  - Do not stage or commit `.env`, `db.sqlite3`, or `node_modules/`.
- Prefer leaving local changes ready for user review unless the user explicitly asks for a commit.

---

## 3. No Vague or Unverified Endpoints

- **Verify every endpoint in backend source before calling it.** Before writing or editing any client request, read `backend/backend/urls.py`, `backend/api/urls.py`, `backend/auth_api/urls.py`, and the corresponding view and serializer to confirm:
  1. Exact URL path (including Django trailing slashes `/`).
  2. Exact HTTP method (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`).
  3. Exact request payload fields and validation rules.
  4. Exact response JSON shape and status codes.
  5. Exact authentication scheme (`Authorization: Bearer <token>` vs DRF `Token <key>`) and `localStorage` key name.
- **No phantom endpoints or dead handlers.** Do not call routes that do not exist, pass query parameters the view ignores (e.g., `?category=` or `?place=` without backend/frontend support), or wire buttons to fake toast messages instead of real actions.
- **No unimplemented stub endpoints left pretending to work.** If an endpoint is not ready (such as `/api/routes/` or password reset email delivery), return a proper `501 Not Implemented` or implement it fully—do not ship fake success responses.
- **Use Vite environment variables for API configuration.** Always read `import.meta.env.VITE_API_URL` (never `process.env.REACT_APP_*` in this Vite project).

### Verified Backend Endpoints

| Method | Path | Source | Notes |
|---|---|---|---|
| `GET` | `/api/campuses/`, `/api/zones/` | `backend/api/urls.py` | Read-only localized zones (UNILAG Akoka seeded via `seed_unilag`) |
| `GET`, `POST`, `PUT`, `PATCH`, `DELETE` | `/api/locations/` (`?search=`, `?type=`, `?campus=`) | `backend/api/urls.py` | Write requires Bearer auth; includes `average_rating`, `review_count`, `confirmation_count` |
| `GET` | `/api/locations/nearby/` (`?lat=`, `?lng=`, `?radius=`) | `backend/api/urls.py` | Proximity duplicate check & dwell detection |
| `POST` | `/api/locations/<id>/confirm/` | `backend/api/urls.py` | Community accuracy confirmation (auto-verifies at 3) |
| `POST` | `/api/locations/<id>/visit/` | `backend/api/urls.py` | Increments location visit popularity on arrival |
| `GET`, `POST` | `/api/locations/<id>/suggestions/` | `backend/api/urls.py` | Community name/alias update suggestions |
| `POST` | `/api/suggestions/<id>/upvote/` | `backend/api/urls.py` | Upvote suggestion (auto-applies at 3 unique upvotes) |
| `GET`, `POST`, `PUT`, `PATCH`, `DELETE` | `/api/reviews/` (`?location_id=`) | `backend/api/urls.py` | Write requires Bearer auth; `unique_together(user, location)` |
| `GET` | `/api/user/stats/` | `backend/api/urls.py` | Authenticated contributor stats & Orbit badges |
| `GET`, `POST`, `DELETE` | `/api/private-zones/`, `/api/dwell-dismissals/` | `backend/api/urls.py` | Per-user privacy zones & dismissed auto-map spots |
| `GET`, `POST`, `PUT`, `PATCH`, `DELETE` | `/api/shortcuts/`, `POST /api/shortcuts/<id>/walk/` | `backend/api/urls.py` | Community shortcuts & walk confirmations |
| `POST` | `/api/traces/` | `backend/api/urls.py` | Privacy-clipped GPS trace ingestion & shortcut promotion |
| `POST` | `/api/routes/` | `backend/api/urls.py` | Hybrid OSRM + Orbit shortcut graph + native landmark directions |
| `GET` | `/api/users/search/` (`?q=`) | `backend/api/urls.py` | Search users to send connection requests |
| `GET`, `POST`, `DELETE` | `/api/friends/`, `POST /api/friends/<id>/respond/` | `backend/api/urls.py` | Connection requests (`accept`, `decline`, `block`) |
| `GET`, `POST`, `PUT`, `DELETE` | `/api/circles/` | `backend/api/urls.py` | Friend circles |
| `GET`, `POST`, `PUT`, `DELETE` | `/api/events/`, `/api/events/join/`, `/api/events/preview/<code>/`, `/api/events/<id>/live/` | `backend/api/urls.py` | Event/party venue rooms, guest invite preview, and live room participants |
| `GET`, `POST` | `/api/live-shares/`, `/api/live-shares/ping/`, `/api/live-shares/stop/`, `/api/live-shares/friends/` | `backend/api/urls.py` | Time-boxed live location sharing, Ghost Mode stop, and live friend feed |
| `WS` | `/ws/live/?token=<bearer>` | `backend/api/routing_ws.py` | Token-authenticated Django Channels live location WebSocket |
| `POST` | `/api/auth/google/` | `backend/api/urls.py` | Primary Google-only login (no email verification); issues unified `auth_api.AuthToken` |
| `POST` | `/api/auth/sign-out/`, `/api/auth/verify-token/` | `backend/auth_api/urls.py` | Unified Bearer token session management (`sign-up`, `sign-in`, `request-password-reset` return `403` while `ALLOW_PASSWORD_AUTH=False`) |
| `GET`, `PUT` | `/api/user/me/`, `/api/user/profile/update/` | `backend/auth_api/urls.py` | Authenticated user profile read/update |
| `GET` | `/api/health/` | `backend/auth_api/urls.py` | Health check (`{"status": "ok"}`) |

---

## 4. No AI Slop

- **No unsolicited documentation spam.** Do not generate extra summary, checklist, report, or duplicate quickstart markdown files (`COMPLETION_SUMMARY.md`, `FINAL_CHECKLIST.md`, `VERIFICATION_REPORT.md`, `IMPLEMENTATION_SUMMARY.md`, `QUICKSTART.md` vs `QUICK_START.md`, etc.). Update `README.md` only when relevant to the task.
- **No fabricated verification claims.** Never claim builds, linters, migrations, tests, or UI responsiveness passed unless you actually executed the command in the current session and observed it succeed. If a tool or environment is missing, state that explicitly.
- **No filler comments or copy-paste artifacts.** Do not leave comments like `# ... (other imports and viewsets)`, `// ... more styles`, duplicate imports, duplicate middleware entries, or raw HTML export dumps (`src/screens/*/code.html`) in active source trees.
- **One canonical implementation per concern.** Do not add parallel apps, duplicate entry points, or duplicate API clients (e.g., `App.tsx` vs `App.jsx`, `api.ts` vs `apiService.js`, `backend/` vs abandoned `server/`). Consolidate rather than duplicating.
- **Verify every change with real checks** before reporting completion:
  - Frontend: `npm run build` (`tsc -b && vite build`) and `npm run lint` in `frontend/`.
  - Backend: `python manage.py check` and `python manage.py test` in `backend/`.

---

## 5. Repository-Specific Engineering Rules

- **Django User Model**: `AUTH_USER_MODEL = 'api.User'` is configured in `backend/backend/settings.py`. Always use `settings.AUTH_USER_MODEL` in model foreign keys and `django.contrib.auth.get_user_model()` in views, serializers, signals, and authentication classes—never `from django.contrib.auth.models import User`.
- **Single Auth Scheme**: Standardize on one token authentication mechanism and one `localStorage` key across all frontend services and backend auth views (email/password + Google OAuth).
- **Single Frontend Entry & Language**: Keep one entry point matching `frontend/index.html` and one canonical router/component tree (TypeScript `.tsx`/`.ts` preferred, since `frontend/package.json` runs `tsc -b`).
- **Styling Consistency**: Use one Tailwind CSS major version (do not mix Tailwind v3 and `@tailwindcss/postcss` v4) and only use classes that are actually defined in CSS/Tailwind config.
