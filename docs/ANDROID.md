# Inkbrain on Android (HUAWEI MatePad Mini)

The APK is the static export of the app (`CAPACITOR=1 next build`) inside a Capacitor 9 shell. No Google services. AI and Bible calls go to the deployed web app (`NEXT_PUBLIC_API_BASE`, default https://inkbrain-one.vercel.app); the Anthropic key stays on Vercel.

## Get the APK

1. On GitHub: Actions tab, workflow "Android APK", open the latest successful run.
2. Download the artifact `inkbrain-<version>-<debug|release>.apk` (a zip containing the APK) from the Artifacts section.
3. On a tag `v*` the APK is also attached to the GitHub Release.

You can start a build by hand with "Run workflow" (workflow_dispatch).

A **release** APK is built only when the four signing secrets below exist. Otherwise a **debug** APK is built (debug-signed, WebView debugging enabled). You cannot update a debug install with a release one (or the reverse, or one signed with a different keystore) without uninstalling first, which wipes the on-device notes.

## Install on the MatePad

1. Copy the APK to the tablet (download it there, or USB / cloud drive).
2. Open it from Files. HarmonyOS asks to allow installs from this source: Settings, Security (or Privacy), More settings, Install unknown apps, enable it for Files / your browser. The exact path differs a bit between versions.
3. If a security check or "risky app" screen appears, choose to continue; the app is not from AppGallery.
4. Open Inkbrain. Landscape and portrait both work.

## Repository settings (owner, one time)

Settings, Secrets and variables, Actions.

Variables (public values, tab "Variables"):

| Name | Required | Value |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | Supabase publishable (anon) key |
| `NEXT_PUBLIC_API_BASE` | no | defaults to `https://inkbrain-one.vercel.app` |
| `NEXT_PUBLIC_OWNER_EMAIL` | no | the single account's email |

The build fails with a clear message if the first two are missing.

Secrets (for a signed release APK; all four or none):

| Name | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | the keystore file, base64 encoded |
| `ANDROID_KEYSTORE_PASSWORD` | keystore password |
| `ANDROID_KEY_ALIAS` | key alias |
| `ANDROID_KEY_PASSWORD` | key password |

Never put the Anthropic key or the Supabase service key here. The APK does not need them.

## Create a signing keystore

Keep this file and its passwords safe, outside the repo. If you lose it you cannot ship updates over an existing install.

```bash
keytool -genkeypair -v -keystore inkbrain.keystore -alias inkbrain \
  -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 inkbrain.keystore > inkbrain.keystore.b64   # macOS: base64 -i inkbrain.keystore
```

Paste the content of `inkbrain.keystore.b64` into `ANDROID_KEYSTORE_BASE64`, and set the alias (`inkbrain`) and the passwords you chose.

Local signed build (optional), in `android/`:

```bash
INKBRAIN_KEYSTORE_FILE=/path/inkbrain.keystore INKBRAIN_KEYSTORE_PASSWORD=... \
INKBRAIN_KEY_ALIAS=inkbrain INKBRAIN_KEY_PASSWORD=... ./gradlew assembleRelease
```

These are also accepted as `-P` gradle properties. `-PversionName` and `-PversionCode` set the version.

## What is configured for the tablet

- Orientation follows the sensor; the activity is resizable (split screen / floating windows), hardware accelerated, `adjustResize` for the keyboard.
- Status and navigation bars are black. `MainActivity` draws edge to edge and pads the WebView by the system bars, display cutout and keyboard, so nothing is covered. CSS `env(safe-area-inset-*)` is therefore 0 inside the APK; that is expected.
- Layout: a custom Tailwind breakpoint `tab` (700px) switches between the bottom tabs and the side rail, because the MatePad Mini is only about 753 CSS px wide in portrait (1280x800 in landscape; about 1205x753 if the density is 340 dpi).
- Back button / gesture (`src/lib/native/back.ts`): UI layers claim it by listening to the cancelable `inkbrain:back` event and calling `preventDefault()`; otherwise it goes back in history, and on the home route it minimises the app.
- `src/lib/native/wake.ts` exports `keepAwake()` (Screen Wake Lock API, no plugin) to call from the note editor. Not wired in yet.
- Stylus: the app uses standard Pointer Events. Android WebView delivers `pointerType: "pen"` with `pressure`; nothing in the Capacitor config blocks it. Palm rejection depends on the M-Pencil and HarmonyOS.
- WebView debugging (`chrome://inspect`) is only on in debug builds (`CAP_DEBUG=1` at `cap sync`).
- Network: fetches are not restricted by Capacitor. The server routes allow the CORS origins `https://localhost`, `capacitor://localhost` and `http://localhost`.

## Not tested yet (needs the device)

- The CI build itself (no Android SDK in the authoring sandbox), installing and running on HarmonyOS 4.
- Stylus pressure, latency, palm rejection and hover with the M-Pencil.
- The rail/tabs switch at the real CSS width in both orientations; edge-to-edge padding, gesture navigation and the keyboard resize.
- Back button behaviour and the wake lock (WebView support varies).
- Sign-in and sync, AI reading and Bible fetches over the network from `https://localhost`.
- Split screen / floating window resizing.
- Release signing with your keystore.

## Optimised release builds (current default)

Every CI run now builds an **optimised release APK** (R8 code shrinking, resource
shrinking, not debuggable). Signing:

- If the four `ANDROID_KEY*` secrets are set, that key is used (best: permanent).
- Otherwise CI signs with a **sideload key kept in the GitHub Actions cache**, so
  each new APK installs over the previous one and keeps your data. GitHub may evict
  an unused cache after ~7 days; if that happens, a new key is made and Android will
  ask you to uninstall the old app first (sync keeps your notes in Supabase). Set the
  secrets to avoid this.
