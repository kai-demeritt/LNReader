#!/bin/sh
# Run from a clean source checkout. No signing credentials enter Gradle or Metro.
set -eu
if [ -e android ]; then
  echo "Use a clean checkout without a generated android directory." >&2
  exit 1
fi
export EXPO_NO_DOTENV=1 EXPO_PUBLIC_LNREADER_EDITION=community
unset EXPO_PUBLIC_KAVITA_HTTP_HOST EXPO_PUBLIC_DEV_PLUGINS
npx --no-install expo prebuild --platform android --no-install
node <<'JS'
const fs = require('node:fs');
const path = 'android/app/build.gradle';
const gradle = fs.readFileSync(path, 'utf8');
if (!gradle.includes("applicationId 'com.kaidemeritt.lnreader.community'")) throw Error('Wrong Android edition');
const release = /(\brelease\s*\{\s*(?:\/\/[^\n]*\s*)*)signingConfig signingConfigs\.debug/;
if (!release.test(gradle)) throw Error('Review the generated release signing configuration');
// Native assertion strings can otherwise contain absolute Gradle cache paths.
const config = 'defaultConfig {';
if (!gradle.includes(config)) throw Error('Missing Android default configuration');
const flags = `
        externalNativeBuild {
            cmake {
                cppFlags "-ffile-prefix-map=\${System.getProperty('user.home')}=/home/builder",
                         "-ffile-prefix-map=\${rootDir.parentFile.canonicalPath}=/src"
            }
        }`;
fs.writeFileSync(path, gradle.replace(release, '$1signingConfig null').replace(config, config + flags));
JS
cd android
./gradlew :app:assembleRelease --max-workers=4
apk=app/build/outputs/apk/release/app-release-unsigned.apk
test -s "$apk"
python3 ../scripts/check-community-apk.py "$apk"
echo "Unsigned APK in android/$apk"
