# LNReader

LNReader is the working name for an offline-first light novel reader for iOS and Android. The project uses Expo, React Native, and TypeScript.

## Local development

Use Node.js 24 and npm. For iOS development, install Xcode and an iOS simulator. For Android development, install Android Studio and the Android SDK, then start an emulator or connect a device.

```sh
npm ci
npm run ios
# Or build for Android
npm run android
```

After installing a development build, use `npm start` to start Metro. Run `npm run typecheck` to check TypeScript.

The first reader milestone is importing a local DRM-free EPUB and opening it offline.
