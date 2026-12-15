# Build an LNReader extension

A repository can hold multiple independent sources. Each source lives in a folder under `sources/`. Add a folder with the CLI and edit its files without changing the app or registering a new screen.

| Choose | When to use it | Runs in |
| --- | --- | --- |
| Catalog | You can publish a list of books and chapter text or links. | Standard and Community |
| Script | Your own API or another permitted source needs custom search, pagination or parsing. | Community and opt-in development builds |

## Try a catalog without a server

Run these commands from an LNReader checkout with Node.js 24. Use a new sibling directory with a lowercase name.

```sh
npm ci
npm run extension -- init ../my-press
npm run extension -- add ../my-press fiction catalog
npm run extension -- build ../my-press
```

Transfer `../my-press/dist/index.json` to your device. In **Browse → Extensions → Import file**, select it, open the repository and install **fiction**. Browse the starter book and open its chapter.

Edit `sources/fiction/catalog.json` to replace the starter content. Each book needs a stable ID, title and chapters. Each chapter needs an ID, title and text. Add `volume` to group chapters. You can add more catalogs with the same command and a different source ID.

The offline build embeds every catalog in one file. It rejects scripts and remote resources. Keep a separate catalog-only repository if you also distribute an offline edition.

## Add a TypeScript plugin

```sh
npm run extension -- add ../my-press serials script
npm run extension -- build ../my-press https://publisher.example/extensions/index.json
```

The URL is an example. Building writes files locally. The generated script works with its own starter content so you can check installation before connecting an API.

Edit `sources/serials/index.ts`. The [SDK](sdk.ts) adapts a default export created with `defineSource` to the Community worker. Methods can return values or promises. Put shared implementation in local TypeScript modules and import them from each source that needs them.

| Method | Return |
| --- | --- |
| `list({ query, page, filters })` | An array of books with stable `path`, `name` and optional `cover`. An empty query means browse. Pages start at 1. Return an empty array at the end. |
| `details(path)` | A chapter list with stable `path` and `name` per chapter. Optional fields include `author`, `summary` and `cover`. A chapter's `page` string can name a volume. |
| `chapter(path)` | Chapter HTML. The reader keeps basic formatting and strips active content. |
| `page(path, pageNumber)` | Optional additional chapter lists. If details includes `totalPages`, implement this for any missing pages. The reader supports up to 50 pages and 5,000 chapters per book. |

For a text or JSON API, set `site` in the manifest to its HTTPS base. Import `fetchText` or `fetchJSON` from `../../sdk`. Both use the app's approved transport. Validate the returned JSON before using it. For example, a chapter method for an API returning a single HTML fragment can be as small as this.

```ts
chapter(path) {
  return fetchText('/chapters/' + encodeURIComponent(path));
}
```

Declare optional `filters` for browsing. Text searches receive an empty filter object. To expose a persistent option, add a switch such as `settings: { notes: { type: 'Switch', label: 'Show notes', value: false } }` and read it with `preference('notes', false)`. Use the same default in both places. Each call runs in a fresh worker.

## Publish and update

1. Edit the display name in `repository.json` and each source's `manifest.json`. Set the language, version and accurate rating (`general`, `mature` or `unrated`). Replace placeholder content and addresses. Only publish material you have permission to distribute. Never include private keys or credentials.
2. Keep network access minimal. Scripts default to GET on their declared site. Optional `permissions` accepts a boolean `post` and an `origins` array of up to three additional exact HTTPS origins. Users review access on installation. Hosted catalog covers and chapter URLs must stay on the catalog origin.
3. Build with your real HTTPS index URL ending in `/index.json`. The CLI checks the app's catalog and repository rules, type-checks and bundles scripts, and limits each generated file to 2 MiB. Validation errors leave the previous output in place. Building does not run the plugin or verify a live service.
4. Upload only the files printed by the successful build to the same directory, publishing the index last. Upload any linked chapter or cover files separately. Serve the files directly without redirects.
5. In **Browse → Extensions → Add URL**, add the index. Check each source, search, open details and read a chapter. Test downloads offline. Use Community for scripts.
6. To release changes, bump the source version and rebuild. Keep the repository ID, hosted index URL, source folder names, book paths and chapter IDs stable so updates retain reader progress. Test **Refresh repository → Update** or import the new offline file.

See the [source guide](../docs/source-catalogs.md) for limits, the supported plugin API and permission review.
