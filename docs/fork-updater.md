# Updates in the ekLuke fork

Use the update icon in the header or **Settings → General → Check Updates**.
Both read the releases of [ekLuke/OtakuSoul](https://github.com/ekLuke/OtakuSoul/releases);
they never use the original project's release feed. With no published release, the
dialog says so and offers the fork's Releases page. With an unsigned installer
build, installing updates is manual from the Releases page.

## Optional signed in-app installation

A maintainer can configure a dedicated Tauri updater signing key pair for the fork
using [Tauri's updater instructions](https://v2.tauri.app/plugin/updater/).
Set the public key in the GitHub Actions repository variable
`OTAKUSOUL_UPDATER_PUBLIC_KEY`. Store the corresponding password-protected
private key and its password in the two fork-specific Actions secrets
`OTAKUSOUL_FORK_SIGNING_PRIVATE_KEY` and `OTAKUSOUL_FORK_SIGNING_PRIVATE_KEY_PASSWORD`.
Never commit the private key or use the upstream project's public key.

For a stable Windows release, bump to a new version, then push the matching
`otaku-win-vX.Y.Z` tag at the reviewed commit on the fork. The Windows workflow
requires all signing inputs on that tag, embeds the fork public key and its
only updater manifest URL, creates signed artifacts, and publishes the Windows
installer, signature, checksum and `latest.json`. A regular branch build
does not receive access to the private key. The update icon
then offers installation inside the app. Tauri verifies the update before installing
it. A first signed fork build must be installed manually; older or upstream builds
cannot migrate to the new trust key via the in-app installer. Increment the app
version before publishing a new release so versions compare correctly.

For ordinary developer builds, or releases without a signing configuration, the
native updater has no endpoint or trusted key. The GitHub release check and link
still work. No GitHub token, key creation, workflow run, or release is needed for
checking the fork's public Releases page.

End-to-end verification with a signed fork release and an older Windows build is
still required after the maintainer configures signing.

## Stable and Beta channels

In the updater window choose **Stable** (the default) or **Beta (try new
features)**. The choice is saved on this computer and can be changed without
reinstalling. The first signed installer is the same starting point for both
channels. Beta sees published preview builds as well as newer Stable builds.
Switching back to Stable never installs an older version; wait for a Stable build
newer than what is installed, or manually reinstall if you deliberately want to
go backwards.

For a Beta release, use a real SemVer with a numbered preview suffix (e.g.
`0.8.6-beta.1`), use the fork-specific release tag
`otaku-win-beta-v0.8.6-beta.1`, and mark it as a **prerelease**, not as latest
Stable. The original `v*` workflow is not part of this publishing path.
Pushing the matching Beta tag runs the same Windows workflow with the existing
fork key and publishes its own signed installer and `latest.json`. The
manifest version must match its tag and its package URL must be a GitHub
asset hosted on that exact release of `ekLuke/OtakuSoul`; arbitrary external
package URLs are rejected. Only published releases are discoverable: drafts do
not opt users into a test build. The Beta check scans the latest 50 published
fork releases when choosing the highest eligible SemVer.
