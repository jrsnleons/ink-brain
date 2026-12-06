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

## 3. Enable email auth

Authentication > Providers > Email: enable it, with both **password** and **magic link** sign-in. Decide whether to require email confirmation (recommended on; sign-up then sends a confirmation mail).

## 4. Redirect URLs

Authentication > URL Configuration:

- **Site URL:** the web URL where the app is served (for local development `http://localhost:3000`).
- **Redirect URLs:** add the web URL with a trailing `/` (e.g. `https://your-app.example/` and `http://localhost:3000/`) and the APK deep link `inkbrain://auth-callback`.

## 5. Environment variables

Copy `.env.example` to `.env.local` (never commit it) and set:

```
NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
```

These two are the only Supabase values the client ever sees. The service-role key and the Anthropic key stay on the server.

For the APK, set the same two variables when running `npm run build` (they are baked into the static export).
