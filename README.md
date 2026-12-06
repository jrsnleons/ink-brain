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
