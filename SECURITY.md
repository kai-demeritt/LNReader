# Security

Security fixes target the latest code on `main`. The local-reader milestone is a historical snapshot.

Please keep vulnerability details private. Use GitHub’s **Security → Report a vulnerability** option if available. If it is unavailable, request a private reporting channel from the maintainer in a new issue with no technical or personal details.

In private, include the affected commit, operating system, impact and a minimal reproduction using synthetic data. Remove authentication keys, server addresses, device identifiers and private books from attachments.

Store builds use built-in readers for Kavita and data-only publisher catalogs. Experimental JavaScript runs in disposable workers in Community and opt-in development builds. The worker and its request bridge have not been independently audited. Test them only in an isolated environment without sensitive data. Never share a build configured with private hostnames or credentials.

Page review opens a live website after approval. The website controls its content and may contact third parties. The markup filter cannot detect all private data. Never sign in or enter secrets. Inspect the filtered HTML before sharing it with an extension. Cancel if you are unsure.
