# ApplyPilot

ApplyPilot is a personal job-application agent for one user. It has two parts:

- **`apps/web`** is a Next.js dashboard on Vercel. It holds your profile, answer bank and preferences. It runs the scouts (Greenhouse, Lever, Ashby, JSearch), the matcher and the quality gates. It also does Gmail sync, the morning digest and CSV export.
- **`apps/extension`** is a Chrome MV3 extension built with WXT. It fills forms on ATS pages: you review and click Submit yourself in assisted mode, or it runs the overnight queue on Greenhouse, Lever and Ashby.

`packages/shared` holds the types, Zod schemas, field matcher and ATS detection used by both apps.

## Requirements

- Node 22+ and pnpm 10 (`corepack enable`)
- Accounts: Vercel, Neon Postgres, Google Cloud (OAuth), Anthropic, plus optional OpenAI (fallback), RapidAPI JSearch and Resend (digest)

## Local setup

```powershell
pnpm install
```

```powershell
Copy-Item apps/web/.env.example apps/web/.env.local
```

Fill in `apps/web/.env.local` (every variable is described in the file). Generate the secrets:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Use one value for `AUTH_SECRET` and a different one for `ENCRYPTION_KEY`. Use a hex value for `CRON_SECRET`.

> `ENCRYPTION_KEY` encrypts sensitive answers and Gmail tokens. If you lose it, that data cannot be read. Keep a copy somewhere safe.

### Google OAuth

1. Google Cloud Console → APIs & Services → OAuth consent screen. Choose **External**, leave it in **Testing**, and add your own Gmail address as a test user. Testing mode needs no Google verification, but refresh tokens expire after 7 days, so you will reconnect Gmail weekly.
2. Credentials → Create OAuth client ID → Web application. Add these redirect URIs:
   - `http://localhost:3000/api/auth/callback/google`
   - `http://localhost:3000/api/gmail/callback`
   - the same two paths on your production URL
3. Enable the **Gmail API**. Put the client ID and secret in `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET`. Set `ALLOWED_EMAIL` to your address. Every other account is refused.

### Database

```powershell
pnpm db:generate
```

```powershell
pnpm db:migrate
```

```powershell
pnpm db:seed
```

The seed creates the profile, preferences and automation rows, plus about 40 common screening questions in the answer bank, unanswered.

### Run

```powershell
pnpm dev
```

The dashboard runs at http://localhost:3000. To build the extension in dev mode with hot reload, run `pnpm --filter @applypilot/extension dev`.

## First run

1. Sign in, open **Settings → Profile**, upload your resume PDF and click **Parse**. Check every field.
2. Go to **Settings → Answer bank** and answer the seeded questions. Sensitive questions (EEO, salary, sponsorship, criminal history) stay out of overnight runs until you tick **auto OK**.
3. **Settings → Tone**: paste 2–3 writing samples and build your tone profile.
4. **Settings → Preferences**: set titles, locations, salary floor, exclusions, the company watch list and banned phrases.
5. **Settings → Connections**: connect Gmail, then pair the extension (next section).
6. Leave **Settings → Automation** on dry run for the first week. Overnight runs then fill forms but stop before Submit.

## Extension

Build it against your dashboard URL:

```powershell
$env:WXT_APP_URL = "https://your-app.vercel.app"; pnpm --filter @applypilot/extension build
```

In Chrome, open `chrome://extensions`, turn on Developer mode, click **Load unpacked** and pick `apps/extension/.output/chrome-mv3`.

**Pairing:** go to Dashboard → Settings → Connections → **Generate pairing code**, then enter the code in the extension popup. The extension stores a revocable token. You can see and revoke tokens on the same page.

**Assisted apply:** open any application form and click **Fill this page** in the panel. Fields the agent could not answer confidently are outlined in yellow. Check everything and click the site's own Submit button. ApplyPilot logs the final values and saves new answers back to the answer bank.

**Overnight runs:** the background worker wakes every 5 minutes inside your window (default 23:00–06:00). It claims one queued job, opens it in a separate window, fills it, checks the gates and submits, with a 2–6 minute gap between jobs. Limits: 15 a night (hard ceiling 40) and 2 per company per 30 days. It runs only on Greenhouse, Lever and Ashby. Workday, LinkedIn, Indeed and unknown sites always go to the review queue. The kill switch in the dashboard header and in the popup stops everything at once.

For overnight runs, the computer must stay awake with Chrome open:

- Windows: Settings → System → Power → Screen and sleep → _When plugged in, put my device to sleep after_ → **Never**.
- macOS: System Settings → Battery → Options → **Prevent automatic sleeping on power adapter when the display is off**. Or run `caffeinate -dims` in a terminal.

## Deploy

1. Push the repo to GitHub and import it in Vercel. Set the root directory to `apps/web`; Vercel detects pnpm and Turborepo.
2. Add every variable from `.env.example` under Project → Settings → Environment Variables, and create a Blob store (this sets `BLOB_READ_WRITE_TOKEN`).
3. Run `pnpm db:migrate` against the production `DATABASE_URL` once.
4. `apps/web/vercel.json` schedules three daily crons (UTC): scout 04:00, score 04:30, digest 12:00. Vercel sends `CRON_SECRET` with each call. Long batches continue on their own in chunks of 25.
5. The Vercel Hobby plan allows only daily crons, so Gmail sync runs hourly from GitHub Actions (`.github/workflows/gmail-sync.yml`). Add the repository secret `CRON_SECRET` and the variable `APP_URL`.

## Models

Every LLM call goes through `llm()` in `apps/web/lib/llm/llm.ts`. It uses Claude structured outputs first, then retries once with plain JSON, then falls back to OpenAI if `OPENAI_API_KEY` is set. You can change the models with environment variables:

| Variable                       | Default                | Used for                                               |
| ------------------------------ | ---------------------- | ------------------------------------------------------ |
| `MODEL_SMART`                  | `claude-sonnet-5-5`    | resume parsing, tone, cover letters, free-text answers |
| `MODEL_FAST`                   | `claude-haiku-5-5`     | job scoring, field mapping, email classification       |
| `OPENAI_MODEL_SMART` / `_FAST` | `gpt-5` / `gpt-5-mini` | fallback only                                          |

## Scripts

| Command                                       | What it does                           |
| --------------------------------------------- | -------------------------------------- |
| `pnpm dev`                                    | web and extension dev servers          |
| `pnpm build`                                  | build everything                       |
| `pnpm typecheck` / `pnpm test` / `pnpm lint`  | checks (run in CI)                     |
| `pnpm db:generate` / `db:migrate` / `db:seed` | Drizzle migrations and seed            |
| `pnpm ext:zip`                                | extension zip for the Chrome Web Store |

CI (`.github/workflows/ci.yml`) runs lint, typecheck, tests and builds, and uploads the extension zip as an artifact. `release-extension.yml` (manual) publishes to the Chrome Web Store with `wxt submit`.

## Tests

- `packages/shared/test`: the field matcher, normalization, dedupe, ATS detection and confirmation detection.
- `apps/web/test`: the quality gates, hard filters, queue decision, scam heuristics, time windows, encryption, signed file URLs and JSON extraction.
- `apps/extension/test`: Greenhouse, Lever, Ashby and LinkedIn adapters against saved HTML fixtures in jsdom. These cover field extraction, filling, resume attach and blocker detection. They are not browser end-to-end tests against live ATS pages.

## Privacy

Everything is stored in your own Neon database and private Vercel Blob store. Files are served only through signed links that expire after 10 minutes. Sensitive answers and Gmail tokens are encrypted with AES-256-GCM. The `/privacy` page in the dashboard explains what is stored and sent to model providers.
