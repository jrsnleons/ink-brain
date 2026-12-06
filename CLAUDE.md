# Inkbrain

A personal handwriting notes app ("second brain"). Read `PLAN.md` first: it has the stack, data model, design rules and phases. The approved screen designs are in `design/*.dc.html` (HTML mockups; open them in a browser, the `support.js` runtime is not included, so read them as markup and styles).

## Must-follow
- Chrome is always AMOLED black. Only the note **paper** changes (sepia / white / black). No global theme toggle.
- No Google services (target is a Huawei tablet): no Firebase, Google sign-in or Play Services.
- The Anthropic API key and Supabase service key only exist on the server. Never put them in client code, the APK or the repo.
- AI never adds tags, links or prayers on its own: it suggests, the user accepts.
- Bible text comes from bolls.life.
- Do not commit secrets or `.env*` files (except `.env.example`).
