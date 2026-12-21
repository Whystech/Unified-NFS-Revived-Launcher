# Troubleshooting

**Storage disappeared:** Reconnect the original SD card or drive and wait for
the desktop to mount it. Use **Retry**. If the mount point changed, pick the
new parent folder that contains the existing launcher storage marker. Do not
set up another profile just because a drive is temporarily missing.

**Folder can't be used:** Check read/write access and available space. Prefer
a direct local filesystem path under home or one of the mount trees listed in
[Permissions](architecture.md). A writable folder can still be unsuitable if
the backing filesystem or portal does not support Chromium's locking or
atomic operations. The minimum launch check reserves 64 MiB; games may
require significantly more.

**WebGPU or Vulkan is unavailable:** In **Settings**, run the graphics check.
Start with **Steam Deck Graphics**. If the browser fails to start or the
diagnostic fails, try **Chromium Defaults** and compare the results. Vulkan
status and renderer come from Chromium; a fallback WebGPU adapter is reported
separately where the API exposes it. Update SteamOS and use `flatpak update
--user` to get the matching graphics extension. Do not disable Chromium
security features to make a site load.

**Site does not load:** Retry the original page or return to the library.
Check the network and site availability. Routes, device checks and game
support are controlled by each website. The launcher does not bypass login,
TLS, cross-origin restrictions or unsupported-device checks.

**Previous browser still running:** Wait for it to exit; if necessary reboot
before reopening the launcher. If an activity record is unreadable, exit the
launcher and reboot to ensure all workers are stopped. Back up
`active-browser.json` from the launcher configuration directory before
removing that record. Do not delete the `games` tree or browser profile locks.

**Controller does not respond:** Check game-window focus, verify Steam Input
is not translating all controls to keyboard/mouse for a site expecting a
gamepad, and press a controller button once so Chromium can expose the pad.
Test the Desktop Mode keyboard path before troubleshooting Gaming Mode.

Use **Export Diagnostics** for browser versions, GPU feature and adapter
details, and recent application errors. Review the export for local paths
before sharing it.
