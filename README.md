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

The first reader milestone is importing a local DRM-free EPUB and opening it offline.
