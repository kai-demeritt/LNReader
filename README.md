# LNReader

LNReader is the working name for an offline-first light novel reader for iOS and Android. The project uses Expo, React Native, and TypeScript.

## Local development

Use Node.js 24 and npm.

- iOS requires Xcode 26.4 or later and an iOS simulator.
- Android requires Android Studio with Android SDK Platform 37 and a running emulator or connected device.

See [Expo SDK 58 platform requirements](https://docs.expo.dev/versions/v58.0.0/#support-for-android-and-ios-versions).

```sh
npm ci
npm run ios
# Or build for Android
npm run android
```

After installing a development build, use `npm start` to start Metro. Run `npm run typecheck` to check TypeScript.

## Offline reader prototype

Open either included edition of *Alice’s Adventures in Wonderland* from Sample books. Use **Import books** to select one or more EPUB or PDF files. The app keeps its own copy of each import, which stays readable if the original is moved or deleted. **Details** shows the embedded title and author when available, along with the format, file name, storage, and reading progress. The library shows embedded EPUB raster covers or PDF JPEG thumbnails when available.

The EPUB reader supports reflowable, DRM-free books with scrolling, illustrations in common raster formats, and previous and next page controls. The reader shows pages based on the current screen and reading settings, while Book Details shows progress through the EPUB’s chapters. The PDF reader uses the document’s original pages and supports scrolling and zoom. The app remembers each book’s place independently.

Under **Settings**, choose continuous vertical scrolling or sideways pages. Night mode follows the device by default and updates the EPUB background and text together. You can also leave night mode on or off. Open **Aa** while reading an EPUB to change text size, typeface, line spacing, and page-turn gestures. PDFs retain their fixed typography and original page colors.

The prototype uses native PDF rendering. Run it in a development build or a release build. Simulator release builds bundle the app and samples so you can test them with Metro stopped.

See the [sample sources](assets/samples/README.md).

## Online sources

Browse a selection of public-domain titles and save chapters to read offline. [Source catalogs](docs/source-catalogs.md) explains how to add a compatible HTTPS feed.
