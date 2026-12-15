# Contributing

Use Node 24 and run `npm ci` from the repository root. See the [README](README.md) for native development setup.

## Where to start

- The app entry point and reader live in `App.tsx`. EPUB parsing and layout are in `src/epub.ts` and `src/epub-page.ts`.
- `src/library.ts` manages imported files. `src/reader-state.ts` owns SQLite migrations, settings and reading history.
- `src/sources.ts` handles online books. The [source guide](docs/source-catalogs.md) explains the development-only plugin runtime.
- Use `EdgeModal` and `ModalScrollView` for dialogs so the background reaches the bottom edge and controls clear system gestures.

## Before opening a pull request

Keep changes focused and use your own Git identity. Describe what changed, how you tested it and which platforms you checked. Include an anonymized screenshot or recording for interface changes.

```sh
npm run typecheck
npm test
node scripts/privacy.mjs --check
npx expo install --check
npx expo export --platform all --source-maps
node scripts/check-release.mjs
npm audit --audit-level=high
```

For reading changes, try both layouts, light and dark themes, a cold launch and an offline resume. The [sample files](assets/samples/README.md) are suitable for testing. For storage changes, test an upgrade with saved progress before testing a new install.

Edit `src/privacy.json` and run `node scripts/privacy.mjs` when data handling changes. Keep signing files, service keys, private hostnames and personal reading material out of commits, logs and screenshots. Report sensitive problems through [the security policy](SECURITY.md).
