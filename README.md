# Crewlist

Crewlist is an unlisted multi-tenant sailing-crew signup application. Each team gets a public schedule and signup page; sailors never need accounts.

## Product surfaces

- **Public team pages:** `/t/<slug>/schedule` shows upcoming races and confirmed crew. `/t/<slug>/signup` lets sailors pick their name and tick the races they can do.
- **Team administration:** `/t/<slug>/admin` provides race, roster, RHKYC Google Calendar CSV import, signup visibility, and co-admin management.
- **Team creation:** `/join` starts the confirmed-email registration and four-step onboarding flow.
- **Owner console:** `/console` manages team status without deleting tenant data.
- **Design previews:** `/mockups/...` uses synthetic data and must never create users or write tenant data.

## Stack and routing

React 19, TypeScript, Vite, Tailwind, and Supabase Auth/Postgres/RLS. The public Supabase anon key is intended for browser use; authorisation belongs in RLS and RPC guards.

`BrowserRouter` serves clean routes. `src/lib/hash.ts` and `src/lib/supabase.ts` preserve legacy shared hash links and Supabase implicit Auth callbacks. Apply required database migrations before deploying frontend code that depends on them.

## Local development

```sh
npm install
npm run dev
```

Validation and production preview:

```sh
npm run lint
npm run build
npm run preview -- --host 127.0.0.1 --port 4173
```

Browser tests must mock Auth and backend writes. Use Testing101 only for separately approved real end-to-end tests; never run destructive tests against Scallywag.

## Deployment and operations

- **Hosting:** GitHub Pages through `.github/workflows/deploy.yml` on `main`.
- **Database:** ordered migrations are recorded in `sql/`. Do not commit seed data or crew contact details.
- **Backup:** `.github/workflows/backup.yml` runs `scripts/backup-to-sheets.mjs` nightly using repository secrets; secret values must never enter source, chat, screenshots, or logs.
- **Email artwork:** `supabase/templates/confirmation.html` is the repository source. Installing or updating the hosted Supabase Confirm signup template is a separate manual configuration step.
