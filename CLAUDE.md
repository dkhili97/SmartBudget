# SmartBudget — instructions for coding sessions

Android app (Capacitor 8 + React 19 + Vite + Tailwind 4), UI in French. Owner ships updates from this folder; phones auto-update from GitHub Releases of `dkhili97/SmartBudget`.

## Layout
- `src/core/` pure engine (types, engine, insights, categorize, migrate). Keep it pure and covered by `src/core/engine.test.ts`.
- `src/services/` storage (localStorage + IndexedDB snapshots), gemini/ai, drive/backup, updater, notifications, native bridge.
- `src/state/` store (`store.update`) and all mutations in `actions.ts`. Screens never mutate data directly.
- `android/app/src/main/java/com/smartbudget/app/` custom plugins `AppUpdater`, `GoogleDriveAuth` (registered in `MainActivity`).

## Rules
- Never change `appId` (`com.smartbudget.app`), the WebView scheme (`androidScheme: 'https'`) or the signing key: phones would stop receiving updates or lose data.
- Data model changes: bump `SCHEMA_VERSION` in `src/core/types.ts` and make `normalizeData` / a migration handle old data. Never drop user data.
- Secrets (Gemini key) must stay out of backups (`stripSecrets`).
- Version lives only in `package.json`; Android versionCode is derived from it (`X*10000+Y*100+Z`).

## Shipping a change ("publish", "release", "push the update")
1. `npm test` and `npm run build` must pass.
2. Run `powershell -ExecutionPolicy Bypass -File scripts/release.ps1 -Bump <patch|minor|major> -Notes "…", "…"` with short French release notes written for the end user. It bumps the version, writes the CHANGELOG section, commits and pushes to `main`.
3. GitHub Actions (`.github/workflows/release.yml`) builds the signed APK and creates Release `vX.Y.Z`; the installed app detects it at launch.
Only push when the owner asks for a release.
