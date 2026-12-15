"""Check Community payloads before signing and before publishing. Use apksigner separately."""
import json
from pathlib import Path
import sys
from zipfile import ZipFile

def check(filename):
    with ZipFile(filename) as apk:
        config = json.loads(apk.read("assets/app.config"))
        if config["android"]["package"] != "com.kaidemeritt.lnreader.community":
            raise ValueError("Unexpected app identifier")
        bundle = apk.read("assets/index.android.bundle")
        if b"window.extensionHost" not in bundle or b"extensions:index-v1" not in bundle:
            raise ValueError("Missing extension runtime")
        markers = [b"/Users/", b"/var/folders/", b"BEGIN PRIVATE KEY", b"BEGIN RSA PRIVATE KEY"]
        home = str(Path.home()).encode()
        if len(home) > 4:
            markers.append(home + b"/")
        for entry in apk.infolist():
            name = entry.filename.lower()
            if name.endswith((".map", ".p12", ".keystore", ".key", ".jks", ".pem", ".env", ".env.local")):
                raise ValueError(f"Unexpected release file: {entry.filename}")
            data = apk.read(entry)
            if any(marker in data for marker in markers):
                raise ValueError(f"Check for private key material or build paths in {entry.filename}")
        print(f"Checked Community {config['version']} payload and {len(apk.infolist())} archive entries")

if __name__ == "__main__":
    check(sys.argv[1])
