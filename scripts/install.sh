#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
flatpak install --user --bundle "${1:-NFS-Revived-Launcher-x86_64.flatpak}"
