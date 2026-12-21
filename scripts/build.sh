#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
id=io.github.nfsrevived.Launcher
bundle=NFS-Revived-Launcher-x86_64.flatpak

if [ "$(uname -s)" != Linux ] || [ "$(uname -m)" != x86_64 ]; then
  echo 'Building the Flatpak requires an x86_64 Linux host.' >&2
  exit 1
fi
for tool in flatpak flatpak-builder; do
  command -v "$tool" >/dev/null || { echo "Install $tool on the Linux build host." >&2; exit 1; }
done

mkdir -p build
flatpak-builder --user --arch=x86_64 --install-deps-from=flathub --force-clean \
  --default-branch=stable --repo=build/repo build/app "flatpak/$id.yml"
flatpak build-bundle --arch=x86_64 --runtime-repo=https://flathub.org/repo/flathub.flatpakrepo \
  build/repo "$bundle" "$id" stable
