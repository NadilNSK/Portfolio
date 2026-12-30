# Nadil Nandinu's portfolio

## AI-Powered Portfolio Project Generator

The Admin Dashboard (`/admin` → **Add Project**) includes an **AI PROJECT GENERATOR** powered by the GitHub REST API and Google Gemini (`@google/genai`) via the server-side Vercel Function `api/generate-project.js` (`/api/generate-project`).

### Configure Gemini & GitHub on Vercel (and locally)

Add the following **server-side** environment variables in **Vercel → Project Settings → Environment Variables** (or in `.env.local` for local development with `npm run dev` / `vercel dev`). **Never** prefix secret keys with `VITE_`:

- `GEMINI_API_KEY` *(required)* — Your Google Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey).
- `GEMINI_FLASH_MODEL` *(optional)* — Fast default multimodal model (defaults to `gemini-helium`).
- `GEMINI_PRO_MODEL` *(optional)* — Higher-reasoning model used in **Deep Reasoning** mode (defaults to `gemini-4-neon`).
- `GITHUB_TOKEN` *(optional, recommended)* — Read-only GitHub Personal Access Token to raise the GitHub API rate limit from 60 requests/hour to 5,000 requests/hour.
- `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` *(already required)* — Used server-side to verify the administrator's Supabase JWT and `public.admin_users` membership as well as restrict screenshot fetches to the `project-media` Supabase Storage bucket.

### How it works

1. Paste any public GitHub repository URL (including subdirectory links such as `https://github.com/NadilNSK/jeepcafe/tree/main/the-jeep-cafe`).
2. Upload one or more project screenshots (stored directly in the existing `project-media` Supabase Storage bucket).
3. Click **Generate Project Details with AI** to inspect real repository manifests/source files and screenshots with Gemini structured JSON output validated by Zod.
4. Review the `VERIFIED`, `INFERRED`, and `NEEDS REVIEW` evidence summary, edit any populated field, and click **Save as Draft** or **Publish Project**.

## Contact form

The Contact Me form submits to the Vercel serverless endpoint `api/contact.js` (`/api/contact`), which delivers emails via the Resend Node.js SDK to `nadilnandinuuni@gmail.com` with the visitor's email set as `Reply-To`.

### Configure Resend on Vercel

1. Create an API key in [Resend](https://resend.com/api-keys) with sending permission.
2. Verify your sending domain (`nadil.tech`) in **Resend → Domains** by adding the required DNS records (DKIM/SPF) at your DNS provider.
3. Add these **server-side** environment variables in **Vercel → Project Settings → Environment Variables** (never prefix with `VITE_`):
   - `RESEND_API_KEY` — your Resend API key (`re_...`)
   - `CONTACT_FROM_EMAIL` — a sender address on your verified domain, e.g. `Portfolio Contact <contact@nadil.tech>`
4. Redeploy on Vercel and submit a test message from `https://nadil.tech/#contact`.

Inputs are validated on both client and server, protected with a honeypot and submission-timing check, and preserved if delivery fails. A direct `mailto:nadilnandinuuni@gmail.com` fallback link is displayed on error.

## Supabase integration & Admin Dashboard

Dynamic portfolio projects, screenshots, and the protected `/admin` console are powered by Supabase (PostgreSQL + Row Level Security + Supabase Auth + Supabase Storage).

### Environment variables

Copy `.env.example` to `.env.local` and set only public client credentials:

- `VITE_SUPABASE_URL` — Project URL (`https://<project-ref>.supabase.co`)
- `VITE_SUPABASE_PUBLISHABLE_KEY` — Publishable key (`sb_publishable_...`)

Never place `SUPABASE_SERVICE_ROLE_KEY` or `sb_secret_*` keys in `VITE_*` variables or frontend code.

### Database & Admin setup (manual SQL Editor steps)

1. Run `supabase/schema.sql` to create `public.admin_users`, `public.projects`, `private.is_admin()`, RLS policies, and the `project-media` Storage bucket.
2. Run `supabase/seed.sql` to upsert the 5 initial published portfolio projects.
3. In **Supabase Dashboard -> Authentication -> Sign In / Providers**, disable **Allow new users to sign up**.
4. In **Supabase Dashboard -> Authentication -> Users**, create your single authorized admin user (with **Auto Confirm User** enabled).
5. Edit the email in `supabase/register-admin.sql` and run it in the Supabase SQL Editor to authorize that account in `public.admin_users`.
6. Open `/admin` to sign in and manage projects (create, edit, upload thumbnails/screenshots, manage tech stacks & GitHub links, publish/unpublish, feature, reorder, and delete).

### Deploying to Vercel

1. Import the repository into Vercel (Vite preset: build command `npm run build`, output directory `dist`).
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` under **Project Settings -> Environment Variables** for Production, Preview, and Development.
3. Keep `vercel.json` so `/admin` and `/admin/*` rewrite cleanly to `/index.html`.
4. Trigger a redeploy after setting environment variables and verify `/` (public published projects) and `/admin` (admin login & CRUD).

## Development

### Education and certifications

Edit `educationData` and `certificationsData` in `src/data/portfolioData.js` to
maintain the Education section. Each entry supports `qualification`, `level`,
`status`, `institution` (or `issuer`), `location`, `period`, `summary`,
`highlights`, and `credentialUrl`. Omitted fields are hidden.

For detailed coursework, add `curriculum: [{ title, items: [...] }]` and/or
`semesters: [{ id, title, courses: [...] }]`. Semester courses can be strings or
objects with `code`, `title`, `description`, and `credits`. The section includes
expandable details and a semester selector when these fields are populated.

The entries reflect the supplied CV: the current Computing and Information
Systems degree, Advanced Level studies, and three certificates/achievements.
Credential links are preserved from the PDF. The reference recording is used
for layout and hierarchy only.

### CV download

The original CV is served from `public/nadil-nandinu-cv.pdf`. The hero button uses
`heroData.cvUrl` and `heroData.cvFilename` in `src/data/portfolioData.js` to
download it as `Nadil-Nandinu-CV.pdf`. To update the CV later, replace that PDF
and keep the same path, or update these two data fields.

Run `npm install`, then `npm run dev`. Use `npm run build` and `npm run lint` to
check the project; run `node --test tests/contact.test.mjs` for contact request
validation.

## Vite template notes

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and Oxlint's TypeScript related rules in your project.
