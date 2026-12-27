# STRAGG — Agency Workspace

Dark Premium web app for STRAGG: authentication, role-based workspace, team join requests, lead pipeline and payout history.

## Stack
- React + Vite
- Supabase Auth + PostgreSQL + Row Level Security
- Lucide icons

## Local setup
1. Install Node.js 20+.
2. Create a Supabase project: https://supabase.com/dashboard
3. In Supabase → SQL Editor, run `supabase/schema.sql`.
4. In Supabase → Project Settings → API, copy Project URL and anon/public key.
5. Copy `.env.example` to `.env` and set:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
6. Run:
   ```bash
   npm install
   npm run dev
   ```
7. Build for production:
   ```bash
   npm run build
   ```

## First administrator
1. Register your own account through the app.
2. Confirm your email if Supabase email confirmation is enabled.
3. In Supabase SQL Editor run:
   ```sql
   update public.profiles
   set role = 'admin'
   where email = 'YOUR_EMAIL';
   ```
4. Sign out and sign in again.

## Deploy
Deploy this Vite project to Vercel, Netlify, or another static host. Add the same two environment variables in the host's project settings. Configure the Supabase Auth Site URL and allowed redirect URLs to your production domain.

## Current functionality
- Public registration and email/password login
- Automatic profile creation with role `member`; users cannot self-assign privileged roles
- Team join request workflow; approval automatically assigns the selected team and recruiter role
- Admin creation of teams and role assignment
- Lead creation with mandatory consent confirmation
- Lead status workflow: pending / accepted / in progress / completed / rejected
- Personal payout history; payout creation and approval restricted to admin
- Responsive dark dashboard and animated STRAGG card

## Important production notes
- This is a deployable starter, not a hosted/live service. You must connect your own Supabase project and deploy it.
- Do not use the Supabase service-role key in the browser. Only the anon/public key belongs in `.env`.
- The current starter keeps lead access restricted to the lead creator and management roles according to the SQL policies. Review your final team access model before launch.
- Before accepting real leads, add your privacy notice, retention policy, and documented consent wording. Avoid collecting unnecessary personal data.
- Configure backups, email verification, password reset, and domain/HTTPS before inviting the whole team.
- Exact commission rules and payout amounts are intentionally not hardcoded; configure them from the agency's approved offer terms.
