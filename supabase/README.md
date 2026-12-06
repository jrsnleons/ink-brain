# Supabase setup

Inkbrain runs without Supabase (on-device only, IndexedDB). Follow this to switch on sync and sign-in.

## 1. Create the project

1. Go to https://supabase.com, create a new project (any region, free plan is fine).
2. Note the **Project URL** and the **anon (public) key** under Project Settings > API. Never use the service-role key in this app.

## 2. Run the migration

Either:

- **SQL editor:** open the SQL editor, paste the contents of `migrations/20261206000000_init.sql`, run it.
- **CLI:** `supabase login`, `supabase link --project-ref <ref>`, `supabase db push`.

The migration enables the `vector` extension (in the `extensions` schema), creates all tables, indexes, `updated_at` triggers and owner-only row-level security policies.

## 3. Create the one user

Inkbrain has a single owner and one password, no accounts UI. In Supabase: Authentication > Users > Add user > Create new user. Email `me@inkbrain.app` (or whatever you set as `NEXT_PUBLIC_OWNER_EMAIL`; it never receives mail), your password, and tick **Auto Confirm User**. Then turn off **Allow new users to sign up** (Authentication > Sign In / Providers) so nobody else can register.

## 4. Environment variables

Copy `.env.example` to `.env.local` (never commit it) and set:

```
NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
```

These two are the only Supabase values the client ever sees. The service-role key and the Anthropic key stay on the server.

For the APK, set the same two variables when running `npm run build` (they are baked into the static export).
