# Sources and extensions

LNReader uses a repository to list installable sources. Installing a source adds it to **Browse**. Books open in the app’s reader and can be saved for offline use. No repository is preinstalled.

| Source | Standard iOS and Android builds | Community and opt-in development builds |
| --- | --- | --- |
| Built-in Kavita client | Yes | Yes |
| HTTPS publisher catalogs and offline JSON files | Yes | Yes |
| Compatible LNReader JavaScript bundles | No | Experimental |
| Paperback manga extensions | No | No |

Use the [extension kit](../extension-kit/README.md) to generate, validate and bundle your own sources.

## Install and manage sources

1. Open **Browse → Extensions**. Paste an HTTPS repository address and choose **Add URL**, or choose **Import file** for a local JSON repository.
2. Open a repository to filter by language or search for a title. Tap **Install** beside a source and review its permissions. Installing an index alone never executes source code.
3. Tap **Browse**, select a book, then choose a chapter or **Start Reading**. Add the book to your library before downloading chapters. Manage downloads from Book Details or **More → Downloads**.
4. To update, choose **Refresh repository** or import a newer copy of the same file. Review **Update** for each source. **Reinstall** retrieves a catalog again if its version did not change. A failed validation leaves the previous installation intact.

Only general-audience entries are visible by default. The publisher supplies the rating. **Content settings** allows adults to declare their age before viewing mature or unrated sources. **Block** suspends a source and access to its cached chapters. **Report** opens GitHub Issues, where you can describe a problem. Do not include private addresses, keys or copyrighted material in reports.

**Remove repository** forgets the index. Installed sources remain available. **Uninstall** removes the installed package and its preferences. Books, progress and explicitly downloaded chapters remain. An installed source is required for uncached chapters. To remove all copies of an embedded catalog, remove the index, uninstall the source and remove any saved books from All books.

## Publish a catalog

For a single offline source, save a JSON object like the following in a UTF-8 file. Replace the fields with your own authorized content. This format also works at an HTTPS URL.

```json
{
  "version": 1,
  "id": "press",
  "name": "Publisher",
  "revision": "1.0",
  "lang": "English",
  "rating": "general",
  "books": [
    {
      "id": "book-id",
      "title": "Book title",
      "author": "Author",
      "chapters": [
        { "id": "chapter-id", "title": "Chapter title", "text": "Chapter body" }
      ]
    }
  ]
}
```

To group chapters under a named volume, add an optional `"volume": "Winter"` to each chapter in the group. Use the same label for consecutive chapters and keep each chapter ID unique within its book.

For an HTTPS catalog, a chapter can have a relative `url` pointing to UTF-8 plain text instead of `text`. To link a chapter from an EPUB source tree, add `"format": "xhtml"` beside the chapter URL. LNReader keeps text and basic formatting, dropping document headers, images, links and executable markup. A book can include `summary` and a same-origin raster image URL in `cover`. File imports must embed all text and omit remote resources. An installation stores a snapshot of the book list. To publish changes, increment the revision and keep book and chapter IDs stable.

For several sources, publish an index like this. The URL on each `lnreaderCatalog` resolves against the index URL. An offline index must replace each `lnreaderCatalog` with a `catalog` object containing `version` and `books`.

```json
{
  "id": "publisher-index",
  "name": "Publisher",
  "sources": [
    {
      "id": "fiction",
      "name": "Fiction",
      "lang": "English",
      "version": "1.0",
      "rating": "general",
      "lnreaderCatalog": "./fiction.json"
    }
  ]
}
```

Publisher indexes accept up to 1,500 entries. Catalogs accept 500 books, 2,000 chapters per book and 10,000 chapters in total. Each file or network response is limited to 2 MiB. Redirects and cross-origin catalog resources are rejected. Searches run locally. The repository URL (or local repository ID) and source ID identify an installation. Keep both stable across updates.

## Connect Kavita

Under **Browse → Extensions → Kavita**, tap **Install** to activate the built-in client. Enter the HTTPS base URL of your server and an Auth Key from [Kavita’s third-party client settings](https://wiki.kavitareader.com/guides/user-settings/3rdpartyclients/). **Connect Kavita** sends the key to that server. Only connect a server you trust.

Browse your EPUB series and open a volume to see its chapters. To switch a saved online book to Kavita, open **Browse → Migrate**, choose the saved title and select a matching series. If the series contains several EPUBs, choose the volume before reviewing the migration. Books already in your library are unavailable as destinations. Reading progress stays on this device. Disconnect in the Kavita settings to remove the saved credential. Revoke a key in Kavita itself.

## Community edition

Community is an experimental sideload build with its own app identifier and library. Use a separate clean checkout for each edition. Never submit Community to a store. Only use sources you trust and have permission to access.

After installing the [native build tools](../README.md#run-locally), run these commands from a fresh Community checkout.

```sh
npm ci
export EXPO_NO_DOTENV=1
export EXPO_PUBLIC_LNREADER_EDITION=community
npx expo run:android --variant release
# Or on macOS with Xcode
npx expo run:ios --configuration Release
```

Keep the edition set for every build in this checkout. These commands create local test builds. Installing on a physical iPhone requires Apple signing. For the standard build, leave the edition unset and generate fresh native projects.

### Development and plugin APIs

Use a disposable simulator with no sensitive data. Set `EXPO_PUBLIC_DEV_PLUGINS=1` in `.env.local` and restart Metro. After native configuration changes, regenerate native projects in a clean checkout. For Android over USB, use `adb reverse tcp:8081 tcp:8081` and `npx expo start --dev-client --localhost`. For a private HTTP Kavita server, the optional `EXPO_PUBLIC_KAVITA_HTTP_HOST` takes one hostname. Avoid HTTP on untrusted networks.

The **LNReader index** button imports the [upstream index](https://github.com/LNReader/lnreader-plugins). You can also enter your own HTTPS array of entries with `id`, `name`, `lang`, `version`, `site` and `url`. The script URL and fixed site must use HTTPS. Entries without a rating are hidden by default. A valid `lnreaderCatalog` takes precedence over a script.

The adapter accepts a CommonJS export or default export with `popularNovels(page, options)`, `searchNovels(term, page)`, `parseNovel(path)` and `parseChapter(path)`. Return lists of `{ name, path, cover? }`, details with a `chapters` array of `{ name, path }`, and chapter HTML respectively. The reader rebuilds chapter markup from an allowlist. Select a JavaScript source and tap **Load more** to request the next page of popular books or search results. Paging stops when a page adds no new book IDs. For paged chapter lists, return an integer `totalPages` and implement `parsePage(path, pageString)` returning `{ chapters }`. The reader uses the first page from `parseNovel` when present, requesting up to 50 pages and accepting up to 5,000 unique chapters. Plugins that encode their own protobuf messages can use the gRPC-Web transport described below. The reader does not supply a protobuf schema or a fetchProto helper.

### Named volumes on main

For JavaScript sources, a chapter’s optional `page` string can name its volume. Book Details groups adjacent chapters with the same name. Tap a heading to collapse or expand it. Chapter numbers, downloads and read marks still follow the full book. Numeric page identifiers do not add headings.

If an extension has a volume switch, enable it under **Browse → Extensions → Installed** and reopen the book from Browse to refresh a saved list. The refreshed volume labels stay available offline.

### Browse filters on main

In Community, install a compatible JavaScript plugin or reinstall it to read its filter definitions. Reinstalling resets its settings and custom permissions. In **Browse → Sources**, select that source with the search field empty. Open **Filters**, change the options and tap **Apply filters**. For groups that support exclusions, tap once to include, twice to exclude and again to clear. **Reset** restores defaults in the form. Apply to refresh the list.

Filters apply to the selected source’s popular list and subsequent pages. They stay out of All sources, Migrate and text searches. The reader keeps the latest selection in memory. An extension can send applied values to its approved sites. Avoid sensitive information.

The worker passes each declared filter as `{ type, value }` in `popularNovels(page, options)` under `options.filters`. Supported controls include Text, Switch, Picker, Checkbox and XCheckbox with string options. The app accepts up to 24 controls and 256 options total, with up to 128 per group. Unsupported definitions keep the plugin’s default value. Try version 1.2.0 of English Classics JS. Prerelease 2 uses defaults.

### Reviewing a rendered page

Community prerelease 2 adds support for `@libs/fetch.fetchViaWebview(url)`. Each task can ask for one page on an approved origin. The reader prompts before opening the page and again before sharing a filtered copy. The page can load third-party resources. Only open public pages you trust and have permission to use.

Tap **Review page** to inspect the text. **Show filtered HTML** displays the exact markup the extension will receive. **Share with extension** returns `{ ok: true, html }`. Cancelling returns `{ ok: false, html: '' }`. Expired tasks and changes to the installed extension can abort the request. Some sites block page review. If a page does not respond, cancel the request. The reader ignores script-supplied selectors and timing options. It does not automate site checks or pass browser cookies to the extension.

### Reviewing network access

In Community prerelease 2, **Review access** shows the script publisher and allowed sites before you install, reinstall or update. GET is the default, including when the publisher requests POST. Turn on **Allow POST** only if needed. It lets the extension submit data to every listed site.

An index entry can request other sites and POST with `"permissions": { "origins": ["https://cdn.example.org"], "post": true }`. If an older index omits an API or image site, verify its address independently before adding it. Enter the full HTTPS origin under **Additional site**, tap **Add**, then review the list before installing. Use the exact site, such as `https://api.example.org`, without paths or wildcards. The limit of three extra sites includes those in the index. An error reporting a blocked site does not establish that the site is trustworthy.

Check active grants under **Browse → Extensions → Installed**. Reinstall to change them. Updating or reinstalling an extension resets POST and manually added sites. These controls are newer than Community prerelease 1, which uses publisher-declared permissions.

### Request formats

Requests can set Accept, Accept-Language, Content-Type and X-Requested-With. POST accepts JSON, plain text and URL-encoded strings of up to 32,768 characters. Community prerelease 2 also accepts text-only multipart forms with up to 64 fields within the same size limit. The host refuses file uploads, redirects, cookies and authorization headers.

For gRPC-Web, Community prerelease 2 accepts a typed array or ArrayBuffer as the POST body with `Content-Type: application/grpc-web+proto`. Send one uncompressed message with a five-byte header, up to 32,768 bytes including the header. Read the response with `response.arrayBuffer()`. The extension must handle the message and trailer frames. A separate API origin must appear in the approved sites list. Approving POST alone never grants another origin.

A disposable Web Worker runs each call in a separate WebView. The host permits up to 12 credential-free HTTPS requests per call to approved sites, with a 20-second deadline. Use `@libs/fetch` for requests and `@libs/storage` for per-installation JSON preferences (32,768 characters, cleared on update or uninstall). See [worker packages](../worker/packages.ts) for available helpers. The runtime is experimental and unaudited. Only install trusted code. An index listing does not establish permission to access a site or redistribute content.

### Source preferences

In Community prerelease 2, a script can expose up to 12 switches through `pluginSettings`. Install or reinstall the source to see the switches under **Browse → Extensions → Installed**. The script reads each selection by key with `storage.get(key)` from `@libs/storage`. Apply the declared default when the key is unset. Reinstalling, updating or removing a plugin clears its preferences. Text and password inputs are unsupported.

### Saved books on main

When a script extension changes its chapter list, reopen the book from **Browse** to refresh it. The reader follows chapter IDs when the order changes. It keeps downloaded chapters available even if the extension hides them. If the source cannot return a list, the saved list remains available. In prerelease 2, a book already in the library can keep an older list after a preference change.

If an extension search fails, Browse shows matching books that have at least one downloaded chapter from that source. Open the source and tap **Retry** after reconnecting. Only downloaded chapters are available offline. These changes are newer than the prerelease 2 APK.

### Switching editions on main

In **Browse → Migrate**, choosing a saved online book sends its title to enabled sources. Select a result and check the edition before confirming. The preview shows where you’ll resume and warns about lost chapter marks or downloads. **Choose another** leaves the saved book untouched.

Migration keeps library memberships, history and book settings. It matches unique chapter titles first. For equal-length editions it can also match remaining chapters by position. Older release feeds only match by title because they can start partway through a book. You cannot replace an edition already in your library.

**Confirm migration** deletes the old edition’s downloaded chapters. Download chapters again from the new source for offline reading. This fix is newer than Android prerelease 2.

## Offline compatibility checks

### Binary chapters

The following check uses a pinned WuxiaWorld plugin and a synthetic chapter response. It verifies the request permissions and multilingual text decoding without contacting the publisher. Passing the check does not establish live access or grant permission to use a service.

```sh
fixture=$(mktemp)
curl -fL https://raw.githubusercontent.com/LNReader/lnreader-plugins/b0684125d1df3d3f3f89df09a504edf674a8c5c2/plugins/english/wuxiaworld.ts -o "$fixture" &&
  node scripts/check-grpc.cjs "$fixture"
rm -f "$fixture"
```

### Royal Road

The Royal Road test runs the upstream TypeScript source or published CommonJS plugin against synthetic listing, details and chapter pages. It exercises the worker interface and the app adapter. It makes no requests to Royal Road, performs no interactive verification and does not establish access to live chapters.

A separate iPhone simulator check used the published 2.3.5 script unchanged in the Community WebView worker. An isolated test build replaced the network transport with a single-entry test index and fictional HTML pages. The test entry was marked general for the synthetic content. The upstream entry is unrated. The app installed the source with GET access, displayed the book and its two volumes, and downloaded both chapters. After relaunch with all extension requests rejected, both chapters opened in continuous mode. This check did not test the live site, sign-in or a store build.

From the reader checkout, download the [pinned plugin source](https://github.com/LNReader/lnreader-plugins/blob/b0684125d1df3d3f3f89df09a504edf674a8c5c2/plugins/english/royalroad.ts) from GitHub and run the check with Node.js 24.

```sh
curl -fL https://raw.githubusercontent.com/LNReader/lnreader-plugins/b0684125d1df3d3f3f89df09a504edf674a8c5c2/plugins/english/royalroad.ts -o /tmp/lnreader-royalroad.ts
node scripts/check-royal-road.cjs /tmp/lnreader-royalroad.ts
curl -fL https://raw.githubusercontent.com/LNReader/lnreader-plugins/1d6413e32c377ffed1a24701ea681b9a4eacddf3/.js/src/plugins/english/royalroad.js -o /tmp/lnreader-royalroad.js
node scripts/check-royal-road.cjs /tmp/lnreader-royalroad.js
```

The test rejects other revisions by SHA-256. Review changes before updating the pin. The Node VM is a test harness and must never run arbitrary user plugins. [Royal Road’s terms](https://www.royalroad.com/tos) restrict automated access without permission.

### Building a Community APK for distribution

Use a fresh checkout of the release tag with Node.js 24, Python 3, JDK 17 and the Android SDK. Run `npm ci` and `./scripts/community-apk.sh`. The script checks the application ID and removes Expo’s default debug signing from the generated release configuration. It produces an unsigned APK. Use Android Build Tools’ `apksigner` to sign it separately with your own key. Android requires the same signing identity for upgrades. Back up your private signing key securely and keep it outside the repository.

An APK built locally with a different certificate cannot update the GitHub build in place. Removing an installed copy can erase its local library. The standard edition and Community use separate application IDs and storage.
