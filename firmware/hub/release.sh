#!/bin/sh
# Collects a build's images into one flat folder: the images, flash_args with
# plain file names, and SHA256SUMS. The Hub page installs from this folder
# (#68), and CI uploads it.
#   sh release.sh <build dir> <out dir>
set -eu
build=$1
out=$2
rm -rf "$out"
mkdir -p "$out"
for f in bootloader/bootloader.bin partition_table/partition-table.bin \
  ota_data_initial.bin physio-hub.bin; do
  cp "$build/$f" "$out/"
done
sed 's#[^ ]*/##' "$build/flash_args" >"$out/flash_args"
(cd "$out" && sha256sum *.bin >SHA256SUMS)
