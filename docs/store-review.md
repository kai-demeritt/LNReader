# Preparing a store release

Use a clean checkout with `EXPO_NO_DOTENV=1` and `EXPO_PUBLIC_LNREADER_EDITION=store`. Never upload Community artifacts. Check the application identifier and confirm it has no `.community` suffix.

A source repository, a simulator build and an approved store listing are separate milestones. Use this checklist for each release candidate.

## Build and verification

1. Start from a fresh checkout of the intended commit, without local environment files, generated native folders or signing credentials. Use Node 24 and run the [contributor checks](../CONTRIBUTING.md). Keep source maps private.
2. Confirm that no HTTP exception is configured. Generate both native projects with `npx expo prebuild --no-install`. Check that Xcode Release uses Info.plist and Debug uses Info-Debug.plist. In Android, inspect the main network security configuration. CI prebuilds both editions with a test host and runs `node scripts/check-native-network.cjs` to catch development exceptions in release settings. Run CocoaPods before archiving iOS.
3. Check that the release excludes the external plugin executor. Try a clean install and an upgrade. Check **Browse → Extensions** for Kavita, HTTPS repositories and local JSON imports. An index may contain JavaScript entries, but these must be unavailable for installation or execution. Verify an upgrade from a development build.
4. Verify the signed archive on a physical iPhone and the signed Android App Bundle through internal testing. Exercise the file picker, EPUB and PDF reading, rotation, offline resume, key removal and deletion. Test Kavita with an authorized HTTPS account and review what leaves the device.
5. Check [Apple’s current SDK requirements](https://developer.apple.com/support/upcoming-requirements/), the archive privacy report, SDK signatures, required reasons and export compliance. Check the [Play target API](https://support.google.com/googleplay/android-developer/answer/16561298), merged permissions, [16 KB page compatibility](https://developer.android.com/guide/practices/page-sizes) and Play pre-launch report. Keep upload keys out of source control.

## Listing and privacy

- Use LNReader consistently with this project’s own icon and description. The name is shared with [an independent Android project](https://github.com/LNReader/lnreader). Check the title, artwork and screenshots against [Apple’s copycat guidance](https://developer.apple.com/help/app-review/guideline-reference/4-1-prevent-copycat-rejection/) and [Play’s impersonation policy](https://support.google.com/googleplay/android-developer/answer/9888374/).
- Publish the [privacy policy](../PRIVACY.md) and support contact at stable, publicly accessible URLs. Verify them signed out. Match the policy to the shipping version, including contact information, server activity, retention and deletion. Complete App Privacy, Data safety, age ratings, content rights, advertising and app access declarations from actual release behavior. See [Play User Data](https://support.google.com/googleplay/android-developer/answer/10144311).
- Confirm rights for all content, artwork and dependencies. Include required attribution and source offers. Review store distribution rights again when accepting contributions under copyleft licenses.
- Describe only shipping features. Describe data-only catalogs accurately. Do not advertise downloadable JavaScript or access to an unaffiliated fiction service. Review [Apple guidelines 2.5.2, 4.7, 5.1 and 5.2](https://developer.apple.com/app-store/review/guidelines/) and [Play Device and Network Abuse](https://support.google.com/googleplay/android-developer/answer/16559646) before changing source capabilities.

## Reviewer walkthrough

Choose a style on first launch. In **Library**, tap **Import books** and select a DRM-free EPUB or PDF from Files. Open the imported book and choose **Start Reading**. Tap the center to show or hide controls. Open **More → Settings → Privacy policy** for the offline notice. No login is required for this flow.

For the optional Kavita feature, provide a working review server with licensed test material and a dedicated, revocable key through the stores’ private review fields. Keep the server available throughout review. Never put reviewer credentials in repository files or screenshots.
