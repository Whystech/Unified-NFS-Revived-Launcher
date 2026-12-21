#!/bin/sh
set -eu
export NFS_FLATPAK_ENTRY=/app/bin/unified-nfs-revived-launcher
exec zypak-wrapper /app/lib/electron/electron /app/lib/launcher "$@"
