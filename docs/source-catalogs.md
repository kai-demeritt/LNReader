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

Use an HTTPS server URL. This build also permits HTTP for `kavita.example.org`, the configured Tailscale server.

## Royal Road

In **Browse → Extensions → Royal Road**, use **Connect chapter catalog** with an author- or publisher-authorized HTTPS catalog in the version 1 format above. The **Royal Road** Browse filter lists books from that catalog. Chapter links point to text files on the catalog host. The app opens these chapters in its EPUB reader and supports downloads.

The same extension can follow a fiction’s Royal Road RSS feed by URL or numeric ID. The feed provides recent releases, and previously seen entries stay in your followed list. RSS entries contain release metadata. An authorized chapter catalog provides the reading text.

### Import an LNReader plugin repository

Open **Browse → Extensions → Royal Road → LNReader plugin repository** and paste an HTTPS `plugins.min.json` URL, such as the [official LNReader manifest](https://raw.githubusercontent.com/LNReader/lnreader-plugins/plugins/v3.0.0/.dist/plugins.min.json). Tap **Import plugin repository**. The app finds the `royalroad` entry and displays its listed version. Refresh or remove the index in the same screen.

iOS and Android use the Royal Road adapter bundled with the app. The index supplies repository metadata. In-app reading still uses a chapter catalog, and RSS follows still use the fiction link or ID. The vendored [RSS source definition](../assets/sources/royal-road.json) is adapter configuration from [LNReader Sources](https://github.com/kai-demeritt/LNReader-sources/tree/7d71cf4). [Upstream manifest format](https://github.com/LNReader/lnreader-plugins/blob/master/docs/docs.md#repository-manifest--install-metadata)
