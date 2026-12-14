<p align="center"><img src="assets/app-icon.png" alt="LNReader icon featuring 书" width="112"></p>

# LNReader

An offline-first reading app for light novels, EPUBs, and PDFs on iOS and Android. The app keeps imported files, reading progress, library organization, and downloaded chapters on your device.

## Read and organize

- **Library.** Import DRM-free EPUB and PDF files, organize them into multiple libraries, and search or sort each library. Book Details shows available covers, summaries, chapter status, and offline storage.
- **Reader.** Read EPUBs in continuous scroll or sideways pages. Tap the center to show the controls. Press and hold a chapter in Book Details to mark it read or unread or mark earlier chapters as read. Reading appearance and typography can be set per book.
- **History.** Find recent books by date or search by title and resume from a saved position. Clearing an entry keeps the book and its bookmark.
- **Downloads.** In **More → Downloads**, select individual chapters, whole books, or all downloads to remove the offline copies.
- **Display.** Night mode follows the system by default. In **More → Settings → Appearance**, enable E-paper mode for a high-contrast interface, sideways pages, and still transitions. Reduce motion is also available on its own.

The app includes two editions of *Alice’s Adventures in Wonderland* for trying the reader. [Sample credits](assets/samples/README.md)

## Browse sources

Project Gutenberg offers public-domain EPUBs. Kavita connects to a library you configure in **Browse → Extensions**. LNReader can also read compatible HTTPS catalogs. Available chapters stream on demand and can be downloaded from Book Details.

**Royal Road** can browse a chapter catalog provided or authorized by an author or publisher. To read those books in LNReader, connect the HTTPS catalog in **Browse → Extensions → Royal Road**. You can also follow fiction IDs through Royal Road’s RSS release feeds. [Source guide](docs/source-catalogs.md)

## Run locally

Install Node.js 24 and npm. For iOS, install Xcode and an iOS simulator. For Android, install Android Studio, Android SDK Platform 37, and an emulator or use a connected Android device. [Expo SDK platform requirements](https://docs.expo.dev/versions/v58.0.0/#support-for-android-and-ios-versions)

```sh
npm ci
npm run ios
# Or run on Android
npm run android
```

Use `npm start` to start Metro for an installed development build. Run `npm run typecheck` to check TypeScript. The PDF renderer requires a native development or release build. Release builds include the JavaScript bundle and the sample books.
