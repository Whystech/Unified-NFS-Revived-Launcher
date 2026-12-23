# Unified NFS Revived Launcher

<img width="1163" height="720" alt="image" src="https://github.com/user-attachments/assets/ff3bf231-496d-4a4d-9410-2240729c7c51" />

An unofficial Steam Deck launcher for 11 browser-based racing game websites.
It packages Chromium with the launcher and gives each catalogue entry a
separate persistent browser profile. It does not emulate games, include game
files or artwork, download assets independently, or change the websites.

## Install and play

**Windows x64:** Extract `Unified-NFS-Revived-Launcher-win-x64.zip` and open
`Unified NFS Revived Launcher.exe` from the extracted folder. Electron is
included; keep the accompanying files together. No installer is needed.

**Linux / Steam Deck:** Use the Flatpak below.

The target is x86_64 SteamOS 3.x or other x86_64 Linux with Flatpak **1.16 or
later**, a graphical session (X11 or XWayland), a working desktop portal,
and compatible graphics drivers. Freedesktop 25.08 is the Flatpak runtime.

In Desktop Mode, open `NFS-Revived-Launcher-x86_64.flatpak` in Discover or run
the commands below from the directory containing a built bundle. See
[Building](docs/building.md) if you do not have one yet.

```sh
flatpak remote-add --user --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo
flatpak install --user --bundle ./NFS-Revived-Launcher-x86_64.flatpak
flatpak run io.github.nfsrevived.Launcher
```

1. Select an existing writable folder on internal storage or a mounted card.
2. Select a game card. The site opens in its own Chromium window.
3. Use the website's normal download and play interface.
4. Close the game window to return to the library. `Ctrl+W` closes the game
   window and `F11` toggles its fullscreen mode. On Windows the library stays
   open behind the game window.

If a site moves, choose **Options > Edit Game URL** on its card. Enter the
new HTTPS address or choose **Restore Original** to use the built-in address.
Changing an address keeps your profile, but a different site origin cannot
read the original site's browser saves.

On the launcher, use the stick or D-pad to move, **A** to select, **B** to go
back, **X** for the selected game's options, and the bumpers to switch sections.
Touch, mouse, and keyboard (arrows, Tab, Enter, Escape) are supported. The game
window receives its own standard Gamepad API input; mappings and controller
support during play are up to the website.

### Steam Gaming Mode

In Desktop Mode, open Steam, choose **Games > Add a Non-Steam Game to My
Library**, and select **Unified NFS Revived Launcher**. If the desktop entry
isn't listed, add `/usr/bin/flatpak` and set launch options to
`run io.github.nfsrevived.Launcher`. Leave Steam compatibility tools disabled.
Switch to Gaming Mode and start the shortcut. If physical or virtual gamepad
input isn't exposed to the launcher, choose a Steam Input layout that maps the
D-pad to arrow keys, A to Enter and B to Escape for *launcher navigation*.
Switch to a gamepad layout when the website needs native gamepad events.

### Updates and uninstallation

For a locally distributed bundle, install the newer bundle using the same
application ID, user installation and branch. Use `flatpak update --user`
if the app was installed from a repository. Close the launcher and game
before updating. To uninstall, run
`flatpak uninstall --user io.github.nfsrevived.Launcher`. Do not add
`--delete-data` if you want to keep the launcher's configuration. External
profiles remain in the selected folder; see [Storage and backups](docs/storage.md).

## Project documentation

- [Building, tests, and release checklist](docs/building.md)
- [Architecture and permissions](docs/architecture.md)
- [Storage, migration, and backups](docs/storage.md)
- [Website compatibility notes](docs/websites.md)
- [Graphics, controller, and storage troubleshooting](docs/troubleshooting.md)

This project is not affiliated with Electronic Arts or any supported website.
Names identify the third-party games and services. Use only sites and assets
you are permitted to access. The launcher source is MIT-licensed; Electron
and Chromium have their own bundled notices.
