# Storage and backups

Choose any existing writable folder the Flatpak can access. The launcher
creates `Unified NFS Revived Launcher/games` under that folder and a storage
identity marker alongside `games`. Profiles are created on demand under
`games/<game-id>/browser-profile`. Configuration is separate, in the Flatpak
user configuration area at `~/.var/app/io.github.nfsrevived.Launcher/config/`.

The entire Chromium profile is persistent, including IndexedDB, OPFS, Cache
Storage, local storage, cookies, and service workers used by the site.
The launcher does not need to understand or transplant their internal formats.
The Revived hub and its Most Wanted entry share the `nfsrevived` profile;
the separate Underground 2 card does not. A website may also use conventional
downloads or its own cloud saves; these are not part of the browser-origin
storage managed here.

## Move or back up your data

- Close the game and use **Storage > Change Storage Folder**.
- **Copy & Switch** copies the managed tree to a new folder, verifies each
  file against the original, and switches the configuration only after the
  copy is published. It checks free space first. Existing destination data
  is never overwritten. The old folder is retained as a backup; you can
  remove it manually after verifying the new location in your games.
- **Use New Folder** leaves the original unchanged. If the selected folder
  contains a valid existing launcher storage marker, it reuses that data.
- For a manual backup, exit both windows and copy the full
  `Unified NFS Revived Launcher` folder, including its marker. To restore it,
  choose the parent of that folder and select **Use New Folder** when
  prompted. Use locally mounted storage; profile formats can depend on the
  Chromium version and operating system.

If a card is removed, no internal fallback profile is created. Reconnect
the same storage at the same path and select **Retry**, or choose its new
mount location using **Use New Folder**. The launcher verifies the marker
before using previously configured paths, so an unrelated disk appearing at
the same mount point does not get an empty replacement profile.

## Per-game options

- **Measure Storage Usage** sums actual file lengths. It is not a filesystem
  block allocation estimate. Totals include reset backups; per-game rows
  measure the current active profile.
- **Clear HTTP Cache** clears the Chromium HTTP response cache, not website
  Cache Storage, IndexedDB, OPFS, cookies, or settings. Some sites may
  re-fetch HTTP resources. There is no general cache-only purge of
  website-managed stores that may mix assets and saves.
- **Back Up and Reset** renames the entire active profile into a sibling
  `reset-backup-*` directory. The next launch starts fresh; this does not
  reclaim disk space. To undo, exit the launcher and game, move the new
  profile aside, and rename the desired backup to `browser-profile`. Delete
  backups manually only if you no longer need them.
