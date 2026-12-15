# Online sources

Open **Browse** to search the bundled Project Gutenberg selection or a catalog you have added. Tap a title to open **Book Details**. Use **Start Reading** to pick up where you left off, or tap a chapter to open it directly. LNReader opens chapters as you reach them and remembers your reading position. Saved chapters open offline. To keep chapters offline, add the book to your library and use **Downloads** in Book Details.

Use **Download all** for all remaining chapters. **Download next 5** and **Download a number** start from your current chapter, skip saved chapters, and continue to the end of the book. Stopping a batch keeps chapters that have already been saved.

**Browse → Downloads** shows each downloaded book and the total size of saved chapter content. **Book Details** shows offline storage per book. Use **Remove** on a chapter or **Remove all downloads** in its chapter list to free the downloaded content and keep your library entry and reading position.

The bundled selection uses Project Gutenberg EPUB files. LNReader loads the source EPUB into memory to read its chapter order and content. Only chapters you explicitly download are saved for offline reading. Project Gutenberg provides information about supported catalog and ebook access. [Project Gutenberg](https://www.gutenberg.org/policy/robot_access.html)

## Add a catalog

Host a version 1 JSON manifest and UTF-8 plain-text chapter files on the same HTTPS origin. Open **Browse → Source repositories**, enter the manifest URL, and tap **Add repository**. Use **Refresh** to retrieve the latest catalog. Open a title again after refreshing to update its chapter list. Existing chapter IDs keep their download and reading history.

```json
{
  "version": 1,
  "name": "Example Press",
  "books": [
    {
      "id": "field-notes",
      "title": "Field Notes",
      "author": "Example Author",
      "summary": "A novel about a journey north.",
      "cover": "images/field-notes.jpg",
      "chapters": [
        {"id": "01", "title": "The Station", "url": "text/field-notes-01.txt"}
      ]
    }
  ]
}
```

Use stable book IDs within each catalog and stable chapter IDs within each book. Optional author, summary, and cover fields appear in the library. File URLs resolve relative to the manifest. Host books you have permission to distribute. Catalogs carry data only, and the app renders chapter text in its existing reader.

## Kavita

Open **Browse → Extensions** and tap **Kavita** to enter the server address and a current Auth Key from Kavita’s [3rd Party Clients settings](https://wiki.kavitareader.com/guides/user-settings/3rdpartyclients/). Connected servers appear under the **Kavita** source filter. The connection uses Kavita’s [Auth Key API](https://wiki.kavitareader.com/guides/api/), and the key stays in the device’s secure storage. If iOS offers to save it again as a password, you can dismiss that prompt.

This source supports EPUB series and local reading progress. Standalone EPUBs use their internal chapter order. Open a series with multiple EPUBs to choose an individual book. Each book has its own chapters, downloads, and reading progress. If an earlier version saved an entire volume, that offline copy is still available from the series list. Downloaded entries stay available offline after disconnecting the server. Other Kavita media formats and server-side progress sync are outside this integration.

Use HTTPS. For a private build that requires HTTP, copy `.env.example` to `.env.local`, set `EXPO_PUBLIC_KAVITA_HTTP_HOST` to one hostname and rebuild from freshly generated native projects. The hostname is visible in the app. HTTP exposes the Auth Key to anyone who can observe unencrypted traffic. Leave this variable empty for shared builds.

## Royal Road

In **Browse → Extensions → Royal Road**, use **Connect chapter catalog** with an author- or publisher-authorized HTTPS catalog in the version 1 format above. The **Royal Road** Browse filter lists books from that catalog. Chapter links point to text files on the catalog host. The app opens these chapters in its EPUB reader and supports downloads.

The same extension can follow a fiction’s Royal Road RSS feed by URL or numeric ID. The feed provides recent releases, and previously seen entries stay in your followed list. RSS entries contain release metadata. An authorized chapter catalog provides the reading text.

## Enable sources from an LNReader plugin repository

Open **Browse → Extensions → Plugin repositories** and import an HTTPS `plugins.min.json` URL. Choose **Enable** for an available source and then **Browse** or **Configure**. The repository stays available across launches. Removing the index leaves enabled sources available. Disable the sample source to hide it from Browse. Royal Road catalog and RSS connections are managed separately in its settings. Books already in your library keep their reading progress.

Choose **Import sample repository → Enable LNReader Samples → Browse LNReader Samples** to read *The Lantern at Low Tide*. The sample index and the same JavaScript plugin ship in the app and in the private LNReader Sources repository. The bundled copy works offline on iOS and Android.

The [official LNReader manifest](https://raw.githubusercontent.com/LNReader/lnreader-plugins/plugins/v3.0.0/.dist/plugins.min.json) identifies Royal Road. Enabling it opens the bundled source's chapter catalog and RSS settings. Upstream plugin entries are matched to their bundled adapter by ID and publisher site. Unavailable adapters are counted in the repository screen.

### Include a chapter catalog in a publisher's repository

A source owner can add the optional LNReader-specific `lnreaderCatalog` property to their `royalroad` entry, for example `"lnreaderCatalog": "./catalog.json"`. The repository and chapter catalog use the same HTTPS origin. The catalog uses the version 1 format above and points to text hosted on that origin.

After importing that repository, **Enable Royal Road** loads the supplied catalog and **Browse Royal Road** lists its books. **Refresh repository** updates the connected catalog together with the index. A regular upstream index omits this property and continues to offer the bundled chapter catalog and RSS settings. Publish a catalog only for stories you are authorized to distribute.

### Royal Road source access

The upstream Royal Road implementation, licensed under MIT, obtains chapter HTML directly from Royal Road and handles its automated-access challenge. Reusing the implementation and obtaining permission to access and display chapters are separate. Production integration needs a Royal Road-approved interface and terms that permit in-app display on iOS and Android. Request separate permission for caching or offline downloads if the interface terms do not cover them. The current app reads authorized chapter catalogs and tracks public RSS releases. [Upstream plugin](https://github.com/LNReader/lnreader-plugins/blob/master/plugins/english/royalroad.ts) · [Upstream license](https://github.com/LNReader/lnreader-plugins/blob/master/LICENSE) · [Royal Road Terms](https://www.royalroad.com/tos)

### Downloadable plugins

The apps use reviewed, bundled adapters. Upstream bundles need a compatible runtime, network and storage APIs, isolation, and an App Review design for downloadable plugins. The [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) cover downloadable code in sections 2.5.2 and 4.7 and third-party content in section 5.2.2. The [upstream plugin contract](https://github.com/LNReader/lnreader-plugins/blob/master/docs/docs.md) describes the JavaScript methods and repository fields.
