# Online sources

Open **Browse** to search the bundled Project Gutenberg selection or a catalog you have added. Open a title, add it to the library, and download the chapters you want to keep offline. Downloaded chapters and reading progress stay in LNReader. Use **Manage chapters** in Book Details to download or open individual chapters later.

Use **Download all** for all remaining chapters. **Download next 5** and **Download a number** start from your current chapter, skip saved chapters, and continue to the end of the book. Stopping a batch keeps chapters that have already been saved.

**Browse → Downloads** shows each downloaded book and the total size of saved chapter content. **Book Details** shows offline storage per book. Use **Remove** on a chapter or **Remove all downloads** in its chapter list to free the downloaded content and keep your library entry and reading position.

The bundled selection uses Project Gutenberg EPUB files. LNReader reads the EPUB chapter order and stores the selected chapter locally. Project Gutenberg provides information about supported catalog and ebook access. [Project Gutenberg](https://www.gutenberg.org/policy/robot_access.html)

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
