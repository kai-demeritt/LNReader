# Reading from sources

Open **Browse → Extensions** to enable a source. Return to **Sources** and tap a book to see its details, open a chapter or add it to a library.

## Try it offline

Choose **Enable sample**, then **Browse** under LNReader Samples. Open *The Lantern at Low Tide* and tap **Start Reading**. Both chapters are bundled with the app. No server, account or repository is needed.

## Connect Kavita

1. Under **Kavita**, tap **Install** to activate the built-in client. Enter the HTTPS base URL of your server and an Auth Key from [Kavita’s third-party client settings](https://wiki.kavitareader.com/guides/user-settings/3rdpartyclients/).
2. Tap **Connect Kavita**. This sends the key to the specified server. Only connect a server you trust. The key is stored in device secure storage.
3. Browse your EPUB series. Open a volume to see its chapters. Reading progress stays on this device.
4. Add the book to your library and use **Downloads** in Book Details to keep chapters for offline reading. **More → Downloads** removes offline copies without losing bookmarks.

Disconnect in the Kavita settings to remove the saved credential. Downloaded books remain on the device. To revoke a key, use Kavita itself.

## Development builds

For a private server that requires HTTP, copy `.env.example` to `.env.local`, set `EXPO_PUBLIC_KAVITA_HTTP_HOST` to one hostname and regenerate native projects from a clean checkout. The hostname is visible in the build. HTTP can expose the key to observers on the network. Use HTTPS wherever possible.

For local plugin development, set `EXPO_PUBLIC_DEV_PLUGINS=1` in `.env.local` and restart Metro. In **Browse → Extensions**, enter the HTTPS URL of an LNReader-compatible `plugins.min.json` index. Review the host and the code before enabling or updating a source.

**Use a disposable simulator with no private data.** External JavaScript runs in the app process and can access data or send network requests. The confirmation prompt does not sandbox code. The standard privacy policy excludes these experimental builds. Disabling a source removes its bundle. Removing a repository alone leaves installed sources enabled.

The runtime implements a subset of the [upstream plugin API](https://github.com/LNReader/lnreader-plugins). Interactive web verification and protobuf requests are unsupported. Repository entries do not establish permission to access or redistribute works. Use content and services you are authorized to access.

Release builds omit the external JavaScript executor, even when the development switch is set. They include the sample and the built-in Kavita integration.
