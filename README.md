<p align="center"><img src="assets/app-icon.png" alt="LNReader icon" width="92"></p>
<h1 align="center">LNReader</h1>
<p align="center">An offline-first light novel, EPUB and PDF reader for iOS and Android.</p>
<p align="center"><a href="https://github.com/kai-demeritt/LNReader/actions/workflows/checks.yml"><img alt="Build and test status" src="https://github.com/kai-demeritt/LNReader/actions/workflows/checks.yml/badge.svg"></a></p>

Import your books, organize them into libraries and pick up where you stopped. No account is required. This is an independent React Native and Expo project, unaffiliated with [LNReader for Android](https://github.com/LNReader/lnreader).

<p align="center">
  <img src="docs/screenshots/library.png" width="230" alt="Library on iPhone with an imported copy of Alice’s Adventures in Wonderland">
  &nbsp;&nbsp;
  <img src="docs/screenshots/night.png" width="230" alt="Night mode showing the first chapter and page controls">
</p>

## Start reading

- **Bring your own books.** Tap **+** in Library to copy DRM-free EPUBs or PDFs into the app. Search, sort and group books into multiple libraries.
- **Try a sample.** In **Browse → Extensions**, choose **Enable sample**, then **Browse**. Open *The Lantern at Low Tide* and tap **Start Reading**. Both chapters work offline.
- **Make it comfortable.** Switch between continuous scrolling and sideways pages. Tap the center to show controls. Set typography per EPUB or choose defaults for new books. Night mode follows the device by default.
- **Track progress.** Long-press a chapter to mark it read or unread. Open History to return to a recent book. Manage offline chapters under **More → Downloads**.
- **Connect your library.** Browse EPUBs on your own HTTPS Kavita server. See the [source guide](docs/source-catalogs.md) for connection steps and development-only plugin support.

## Build locally

Use Node.js 24 and npm. Install Xcode and an iOS simulator on macOS for iOS, or Android Studio with SDK Platform 37, a compatible JDK and an emulator for Android. The PDF viewer requires a native build.

```sh
git clone https://github.com/kai-demeritt/LNReader.git
cd LNReader
npm ci
npm run ios
# Or, for Android
npm run android
```

The first build generates native projects. For later JavaScript changes, use `npm start` with the installed development build. No credentials or environment files are needed. To test file import, transfer an [example EPUB or PDF](assets/samples/README.md) to the device.

## Project information

[Contributing](CONTRIBUTING.md) · [Privacy](PRIVACY.md) · [Security](SECURITY.md) · [Store review checklist](docs/store-review.md) · [License](LICENSE)

Copyright © 2026 kaidemeritt. The original code is licensed under [GPL-3.0-only](LICENSE).

The repository includes Project Gutenberg editions of *Alice’s Adventures in Wonderland* for testing. See the [sample credits and rights information](assets/samples/README.md). Third-party software and books retain their respective licenses.
