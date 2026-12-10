# Inkbrain

A personal handwriting notes app ("second brain"): write with a stylus, keep the original ink, and let AI turn it into searchable text. Built with Next.js (static export), Tailwind CSS, Supabase and Capacitor (Android). No Google services.

See [PLAN.md](./PLAN.md) for the stack, data model, design rules and phases.

## Develop

```bash
npm install
npm run dev        # http://localhost:3000
```

Other scripts: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` (normal Next build for Vercel, includes the server routes), `npm run build:app` (static export to `out/` for Capacitor), `npm run cap:sync` (`build:app` then sync the Android project).

### Two builds

- **Web (Vercel):** `npm run build`, a normal Next build. Server routes live in `src/app/api/**/route.server.ts` (currently `/api/read-page`, which calls Claude). Set `ANTHROPIC_API_KEY` in the Vercel project settings.
- **APK:** `CAPACITOR=1` (`npm run build:app`) switches to `output: 'export'` and drops `server.ts` from `pageExtensions`, so route handlers are ignored. The APK calls the deployed web app: set `NEXT_PUBLIC_API_BASE` to its URL when building the APK.

## Environment variables

Copy `.env.example` to `.env.local` and fill in:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` (public anon key only)
- `NEXT_PUBLIC_OWNER_EMAIL` (optional; the single account's email, default `me@inkbrain.app`)
- `ANTHROPIC_API_KEY` (server only, set in Vercel; never `NEXT_PUBLIC_`)
- `NEXT_PUBLIC_API_BASE` (APK builds only: the deployed web URL; empty on the web)

Sign-in is one password. In Supabase create one user (Authentication > Users > Add user, email `me@inkbrain.app`, your password, Auto Confirm), then turn off "Allow new users to sign up".

Service-role keys and the Anthropic API key are server-only and never go in this repo, the client or the APK.

## Android

The Android project in `android/` wraps the static export (`out/`) with Capacitor. It has no Google services (no Firebase, Play Services or Google sign-in) and an always-black theme.

```bash
npm run cap:sync        # build the web app and copy it into android/
npx cap open android    # open in Android Studio, then Run / Build APK
```

CI builds the APK on every push to `main` (GitHub Actions, artifact `inkbrain-<version>-<debug|release>.apk`). Setup, installing on the HUAWEI MatePad Mini and signing: see [docs/ANDROID.md](./docs/ANDROID.md).

The `inkbrain://auth-callback` deep link is registered on `MainActivity` (currently unused: sign-in is password only). See [supabase/README.md](./supabase/README.md) for backend setup.
