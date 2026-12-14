# Deployment (Vercel)

The app deploys to **Vercel** from the `main` branch. Vercel serves the web app as static files
(`apps/web/dist`) and runs the API as one serverless function (`api/index.js`), which wraps the
same NestJS app that `npm run dev:api` runs locally. Everything is configured in `vercel.json`.

| Piece | Where it runs |
|---|---|
| Web app (React) | Vercel CDN, `apps/web/dist` |
| API (`/api/*`) | Vercel function `api/index.js`, up to 300 s per request |
| Database | Hosted PostgreSQL, e.g. Neon (Vercel Marketplace) or Supabase |
| Scheduled sync + data retention | Vercel Cron → `GET /api/cron/sync`, daily at 01:00 UTC |
| Database migrations | During every build (`npm run vercel-build` runs `prisma migrate deploy`) |

## 1. Database

Create a PostgreSQL 15+ database (Neon via **Vercel → Storage** is the quickest). Use its
**pooled** connection string and add `sslmode=verify-full`, which production requires:

```
postgresql://user:password@host/db?sslmode=verify-full
```

## 2. Vercel project

1. **Vercel → Add New → Project**, import the GitHub repository. Keep the root directory as the
   repository root; `vercel.json` sets the install, build and output settings.
2. Add the environment variables below (**Settings → Environment Variables**, Production).
3. Deploy. Every push to `main` deploys again.

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `PUBLIC_BASE_URL` | `https://<your-app>.vercel.app` (or your custom domain) |
| `ALLOWED_ORIGINS` | same as `PUBLIC_BASE_URL` |
| `DATABASE_URL` | the connection string from step 1 |
| `SESSION_SECRET` | 64+ random characters: `openssl rand -base64 48` |
| `AUTH_MODE` | `password` (the default): username + password accounts |
| `ADMIN_EMAILS` | the first Admin's username, e.g. `subash.s@cspl.com` |
| `INITIAL_ADMIN_PASSWORD` | 12+ characters; used once to create that first Admin (step 3) |
| `ADO_ORG_URL` | `https://dev.azure.com/<org>` |
| `ADO_AUTH` | `pat` (or `client-secret` with `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`) |
| `ADO_PAT` | read-only PAT: *Work Items: Read*, *Project and Team: Read* |
| `ADO_PROJECTS`, `ADO_TEAM` | what to sync |
| `GROQ_API_KEY`, `GROQ_MODEL` | AI summaries (optional) |
| `CRON_SECRET` | 16+ random characters; Vercel Cron sends it to `/api/cron/sync` |
| `NODEJS_HELPERS` | `0`, so Vercel doesn't pre-parse request bodies (NestJS does it) |

Leave `STATIC_DIR` and `HOST` unset on Vercel.

## 3. First log in and users

1. Open the app and log in with the username from `ADMIN_EMAILS` and `INITIAL_ADMIN_PASSWORD`.
   This creates the first Admin account, and the app asks you to set your own password at once.
2. **Account menu → Admin → Users → Add user** for each person: username, name, work email
   (matches their Azure DevOps work), role and a generated temporary password. Share the password
   privately; they set their own at first log in.
3. Once the first Admin exists, `INITIAL_ADMIN_PASSWORD` does nothing more; you can delete it.

Passwords are stored as salted scrypt hashes. Five wrong passwords in a row lock an account for
15 minutes; an Admin's **Reset password** unlocks it. Resetting a password, changing a role or
removing a user signs that person out everywhere.

Microsoft sign-in is still available: set `AUTH_MODE=entra` with `ENTRA_TENANT_ID`,
`ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET` and the redirect URI
`https://<your-app>.vercel.app/api/auth/callback`.

## 4. Keeping data fresh

- **Vercel Cron** runs a sync once a day (the Hobby plan allows daily jobs only). On the Pro plan,
  change `crons[0].schedule` in `vercel.json`, e.g. `*/15 * * * *`.
- **Sync now** in the app starts a sync at any time.
- **Near-real-time (optional):** in Azure DevOps, add a service hook (*Web Hooks*, event
  *Work item updated*) to `https://<your-app>.vercel.app/api/webhooks/ado` with Basic auth, and
  set `WEBHOOK_BASIC_USER` (8+ characters) and `WEBHOOK_BASIC_PASSWORD` (24+ characters).

A full sync of a large project can take several minutes; one request is limited to 300 seconds.
Later syncs are incremental and take seconds.

## CI

`.github/workflows/ci.yml` runs typecheck, lint, tests and `npm audit` on every push; CodeQL and
secret scanning run in their own workflows. Vercel builds and deploys separately.
