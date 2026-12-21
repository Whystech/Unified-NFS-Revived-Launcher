# Architecture and permissions

Electron 45.8.2 is pinned to the upstream stable x86_64 archive and SHA-256.
The Flatpak app contains that Chromium runtime. It inherits the
Freedesktop 25.08 Electron BaseApp for system libraries and Zypak. Zypak launches
Chromium subprocesses using Flatpak's sandbox mechanisms; the app does not set
`--no-sandbox`, disable TLS checks, or relax origin isolation.

The main process owns the native file chooser and configuration. Its local UI
exposes a narrow IPC API through a sandboxed preload. A separate Electron
process uses `session.fromPath` to give the selected game an on-disk Chromium
session. Website windows have neither Node nor a launcher preload. Chromium
retains normal HTTPS, cookies, service workers, WASM and web storage semantics.
SharedArrayBuffer still depends on the website's cross-origin isolation
headers. Known community links open in the default browser; ordinary HTTPS
navigation and secure popups within a game session remain available for
authentication and redirects. Non-HTTPS navigation is blocked, except for
blank popup bootstrap. The launcher doesn't grant website microphone,
camera, geolocation, or direct host filesystem permissions.

Only one game or cache worker can run at a time. The launcher uses Electron's
single-instance guard. Before a worker can open a profile, the launcher records
the worker PID and sends a start message over a private local socket (a named
pipe on Windows). The worker watches that connection; on normal shutdown it
closes windows, flushes Chromium storage and exits before the launcher
allows profile operations again.

The Linux defaults are X11/XWayland, ANGLE Vulkan, Chromium Vulkan features
and Linux WebGPU opt-in. The graphics check runs with the selected game flags
in a separate browser process. It tries a WebGPU adapter, a device, and a
small queue submission, and shows Chromium's separate Vulkan feature status.
Neither renderer strings nor flags alone verify the backend Dawn used for a
particular site's workloads. See [Troubleshooting](troubleshooting.md).

## Flatpak access

- Network: site HTTPS and the sites' ordinary multiplayer/session requests.
- X11 and IPC: compatible XWayland/Gamescope window path; the app does not
  request native Wayland access.
- DRI and PulseAudio: accelerated graphics and sound. Flatpak supplies the
  appropriate Freedesktop graphics extensions when available.
- Input device access: allows Chromium to see controllers. No general
  `--device=all` permission. Requires Flatpak 1.16 or later.
- Home and common mount trees `/run/media`, `/media` and `/mnt`: permit
  persistent Chromium profiles on native filesystems. The folder chooser
  uses Electron's XDG portal support where available. A document-portal
  grant may expose a folder outside the mapped trees; its lifetime,
  permissions and database locking behavior depend on the portal and backing
  filesystem. Prefer directly mounted local storage. There is no `host`
  filesystem grant and the app does not change host permissions or mount
  drives. Paths that the sandbox cannot access are rejected.

References: [Flatpak Electron guide](https://docs.flatpak.org/en/latest/electron.html),
[Flatpak permissions](https://docs.flatpak.org/en/latest/sandbox-permissions.html),
[Electron Session API](https://www.electronjs.org/docs/latest/api/session),
[Chromium WebGPU troubleshooting](https://developer.chrome.com/docs/web-platform/webgpu/troubleshooting-tips),
and [GPUWeb implementation status](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status).
