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

Open either included edition of *Alice’s Adventures in Wonderland* from Sample books. Use **Import a book** to add a local EPUB or PDF to the library. Imported files are copied to the app’s storage and stay in the library after relaunch.

The EPUB reader supports reflowable, DRM-free books with scrolling, illustrations in common raster formats, and previous and next section controls. It applies its own reading styles. The PDF reader supports scrolling and zoom on the original pages. Reading position resets when a book is reopened.

The prototype uses native PDF rendering. Run it in a development build or a release build. Simulator release builds bundle the app and samples so you can test them with Metro stopped.

See the [sample sources](assets/samples/README.md).
