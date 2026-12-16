<p align="center">
  <img src="assets/app-icon.png" width="80" alt="">
</p>
<h1 align="center">LNReader</h1>
<p align="center">
  <strong>An open-source light novel reader for iOS and Android</strong><br>
  Discover books through extensions, connect to Kavita, or import your own EPUBs and PDFs.
</p>
<p align="center">
  <a href="https://github.com/kai-demeritt/LNReader/actions/workflows/checks.yml"><img alt="Build and test status" src="https://github.com/kai-demeritt/LNReader/actions/workflows/checks.yml/badge.svg"></a>
</p>
<p align="center">
  <a href="https://github.com/kai-demeritt/LNReader/releases/tag/v0.2.0-community.2">Android prerelease</a> ·
  <a href="#run-locally">Run locally</a> ·
  <a href="#online-sources">Online sources</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

<p align="center">
  <img src="docs/screenshots/library.png" width="29%" alt="iPhone library with an imported copy of Alice’s Adventures in Wonderland">
  &nbsp;
  <img src="docs/screenshots/night.png" width="29%" alt="Chapter one in night mode with page controls on iPhone">
  &nbsp;
  <img src="docs/screenshots/extensions.png" width="29%" alt="Android extension manager with options to add a repository, import a file or install Kavita">
</p>

## Get the app

**Android** · [Download Community 0.2.0 prerelease 2](https://github.com/kai-demeritt/LNReader/releases/tag/v0.2.0-community.2). This signed APK is experimental. Verify its checksum before sideloading and install only trusted extensions. Install over prerelease 1 to keep your library and downloads. Community has its own library and can coexist with the standard build.

**iOS** · [Build with Xcode](#run-locally) on macOS. Installing on a physical iPhone requires signing. There is no App Store or Play Store release.

## Library and reading

- **Bring your own books.** Tap **Library → +** to copy DRM-free EPUBs and PDFs into the app. Group books into libraries, each with its own sort order.
- **Set your reading preferences.** Scroll continuously across EPUB chapters or swipe through pages. Set typography for a single book or change the defaults. Night mode follows the device by default.
- **Pick up where you stopped.** Reopen your last book or return through History. Long-press a chapter to change its read status.

No LNReader account is required. Your library, history and reading progress stay on the device. There is no cross-device progress sync.

## Online sources

Open **Browse → Extensions** to add a source. Tap **English classics** to try the [optional catalog](https://github.com/kai-demeritt/LNReader-extensions) and install it after reviewing access. No books or sources are installed automatically.

| Source | What works today |
| --- | --- |
| [Kavita](docs/source-catalogs.md#connect-kavita) | Connect your HTTPS server with an Auth Key. Search EPUB series, open a volume and read chapters in the app. |
| [Publisher catalogs](docs/source-catalogs.md#publish-a-catalog) | Add a compatible HTTPS repository or import a JSON file. Review permissions, install a source and browse its books. |
| [JavaScript plugins](docs/source-catalogs.md#community-edition) | Experimental in LNReader Community and opt-in development builds. Only a subset of LNReader plugin APIs works. Standard builds exclude the script runner. |

Community prerelease 2 adds [site and POST permissions](docs/source-catalogs.md#reviewing-network-access), page review and extension settings. Try the [English Classics JavaScript plugin](https://github.com/kai-demeritt/LNReader-extensions#community-plugin) with **GET only**. You can toggle endnotes under **Browse → Extensions → Installed**.

**For offline access**, add an online book to your library and download chapters from Book Details. Manage saved chapters under **More → Downloads**. Adding a book alone leaves its chapters online.

**Build your own source** with the [extension kit](extension-kit/README.md). Start with an offline JSON catalog or write a TypeScript plugin for Community. The CLI builds a repository from independent source folders and checks it before publication.

## Run locally

The default build uses data-only extensions. [Build Community](docs/source-catalogs.md#community-edition) to test third-party JavaScript in a separate app.

Build from `main` for current features. [v0.1.0-local](https://github.com/kai-demeritt/LNReader/releases/tag/v0.1.0-local) marks the first library and reader milestone.

Use Node.js 24 and npm. For iOS, install Xcode and an iOS simulator on macOS. For Android, install Android Studio with SDK Platform 37, a compatible JDK and an emulator. The PDF viewer requires a native build.

```sh
git clone https://github.com/kai-demeritt/LNReader.git
cd LNReader
npm ci
```

Run `npm run ios` or `npm run android`. The first build generates the native project. For subsequent JavaScript changes, run `npm start` and open the installed development build. Local reading needs no credentials or environment files.

## How it works

LNReader uses TypeScript, React Native and Expo. Local files and online chapters share the library and reading history.

- [Library](src/library.ts) copies imports into app storage. [SQLite](src/reader-state.ts) stores metadata, chapter state, reading positions and downloads.
- [Source adapters](src/sources.ts) resolve books and chapters from [Kavita](src/kavita.ts) and [installed sources](src/plugin-runtime.ts). The [reader](App.tsx) checks for a saved chapter before fetching it.
- [Continuous integration](.github/workflows/checks.yml) runs type checks, tests and both mobile exports. A [release check](scripts/check-release.mjs) inspects source maps to catch accidental inclusion of the experimental plugin runner.

Run `npm run typecheck` and `npm test` before submitting changes.

## Project information

This is an independent project, unaffiliated with [LNReader for Android](https://github.com/LNReader/lnreader). Use [GitHub Issues](https://github.com/kai-demeritt/LNReader/issues) for feedback and the [security guide](SECURITY.md) for private reports.

[Privacy](PRIVACY.md) · [Store review checklist](docs/store-review.md) · [GPL-3.0-only](LICENSE)

Copyright © 2026 kaidemeritt.
