# Building and validating

On x86_64 Linux, install Flatpak 1.16+, `flatpak-builder`, and optionally
Node.js 24+ for source tests. Add a user Flathub remote:

```sh
flatpak remote-add --user --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo
sh scripts/build.sh
sh scripts/install.sh
```

The build script exports `NFS-Revived-Launcher-x86_64.flatpak` on the `stable`
branch. The manifest pins the Electron archive and checksum, and uses the
25.08 SDK, runtime and BaseApp branches. Their patch revisions track Flathub;
this makes the build repeatable but does not promise identical bits across
runtime updates. No separate Chromium or npm runtime dependencies are
installed inside the package.

On Alpine Linux 3.25, install `vips-jxl` if `appstreamcli compose` reports
that libvips has no JPEG XL support.

The GitHub workflow builds the bundle as a downloadable workflow artifact.
To publish a release, first verify an installed bundle and the hardware tests
below, then tag the tested revision and attach the bundle and its checksum.
The workflow does not publish releases or deploy to a remote.

## Automated checks

```sh
npm test
node tests/run-electron-smoke.js /path/to/electron
```

The second command requires an official Electron 45.8.2 executable and a
graphical session. It stages a temporary copy, uses a local HTTPS protocol
fixture without contacting the game sites, and exercises the native launcher
window, real browser child processes, persistent OPFS, IndexedDB and local
storage, migration, HTTP cache clearing, and the graphics probe. The test
supplies the folder chooser response; it does not test the desktop portal.

Validation on Windows passed all five source tests and the Electron 45.8.2
smoke test. The browser probe obtained a usable WebGPU device; Chromium did
not report Vulkan on that host. The x86_64 bundle was built and installed with
Flatpak 1.18.6 in an Alpine Linux 3.25 VM. The installed launcher opened in a
1280x800 virtual X11 session. This checks packaging and startup, not Deck GPU
acceleration, the storage portal, or Gaming Mode.

## Linux and Steam Deck release checks

Before calling a bundle verified:

1. Install the exact bundle on x86_64 Linux, then on Steam Deck. Launch from
   Desktop Mode and Steam Gaming Mode. Verify 1280x800 scaling and focus return.
2. Test the portal picker on internal storage and a real microSD, including
   spaces in the folder name. Restart the app, remove/reconnect the microSD,
   reboot SteamOS, and install an update without losing configuration or saves.
3. On Deck LCD and OLED, run GPU diagnostics in each mode. Confirm a usable
   non-software adapter and Vulkan acceleration; test site graphics in play.
4. Test Deck and external controllers, touchscreen, keyboard and mouse.
   Verify controller input switches to the game and back without duplication.
5. Launch all reachable games, verify their normal data setup, close and
   relaunch, and check saves and asset persistence. Check the Revived hub and
   its Most Wanted route separately. Retest the UPU domain.
6. Verify two launcher starts do not open competing profiles. Test cache
   clear, reset/restore, migration and unavailable/full destination behavior
   using disposable profiles.

Linux packaging and Deck hardware checks require a Linux build and hardware
environment; a passing Windows or headless source test is not a substitute.
