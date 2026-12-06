# Inkbrain

A personal handwriting notes app ("second brain"): write with a stylus, keep the original ink, and let AI turn it into searchable text. Built with Next.js (static export), Tailwind CSS, Supabase and Capacitor (Android). No Google services.

See [PLAN.md](./PLAN.md) for the stack, data model, design rules and phases.

## Develop

```bash
npm install
npm run dev        # http://localhost:3000
```

Other scripts: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` (static export to `out/`), `npm run cap:sync` (build and sync the Android project).

## Environment variables

Copy `.env.example` to `.env.local` and fill in:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` (public anon key only)

Service-role keys and the Anthropic API key are server-only and never go in this repo, the client or the APK.

## Android

The Android project in `android/` wraps the static export (`out/`) with Capacitor. It has no Google services (no Firebase, Play Services or Google sign-in) and an always-black theme.

```bash
npm run cap:sync        # build the web app and copy it into android/
npx cap open android    # open in Android Studio, then Run / Build APK
```

The `inkbrain://auth-callback` deep link is registered on `MainActivity` for Supabase auth redirects (wired up in phase 5). See [supabase/README.md](./supabase/README.md) for backend setup.
