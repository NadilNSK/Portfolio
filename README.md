# Nadil Nandinu's portfolio

## Contact form

The Contact Me form submits to FormSubmit and delivers submissions to
`nadilnandinuuni@gmail.com`. The recipient is configured in `src/lib/contact.js`.
No Gmail password, app password, or API key belongs in the frontend.

### Activate email delivery

1. Open the website through `npm run dev` or its deployed HTTPS URL.
2. Submit a test message using Contact Me.
3. Open the FormSubmit confirmation email in `nadilnandinuuni@gmail.com` (check
   Spam too) and click **Activate Form**. This confirms the recipient address;
   delivery remains pending until activation is complete.
4. Submit another message from the deployed site and confirm it arrives. When
   deploying to a new URL, complete any confirmation FormSubmit requests there.

The form includes name, sender email, optional phone/subject, and message. Reply
to a notification to respond to the sender. Inputs are preserved when a request
fails; the success state is shown only after the service confirms acceptance.
An accepted request is not a guarantee of inbox placement. A direct email link
is available if a request fails or email activation is pending.

Form submissions are processed by FormSubmit. See its
[setup documentation](https://formsubmit.co/) and
[AJAX documentation](https://formsubmit.co/ajax-documentation).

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
