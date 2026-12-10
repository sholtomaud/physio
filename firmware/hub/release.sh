#!/bin/sh
# Collects a build's images into one flat folder: the images, flash_args with
# plain file names, and SHA256SUMS. The app image is signed with the owner's
# key (#70); its public-key digest goes in signing-key.sha256. The Hub page
# installs from this folder (#68), and CI uploads it. Runs in the ESP-IDF
# image, which has espsecure.
#   sh release.sh <build dir> <out dir> <signing key .pem>
set -eu
build=$1
out=$2
key=$3
if [ ! -f "$key" ]; then
  echo "No signing key at $key. Run 'make firmware-key' once, and back the key up." >&2
  exit 1
fi
mkdir -p "$out"
for f in bootloader/bootloader.bin partition_table/partition-table.bin \
  ota_data_initial.bin; do
  cp "$build/$f" "$out/"
done
# RSA-PSS signatures are salted, so a signed image differs on every run; the
# unsigned build underneath is the reproducible part.
espsecure sign-data --version 2 --keyfile "$key" \
  --output "$out/physio-hub.bin" "$build/physio-hub.bin" >/dev/null
espsecure digest-sbv2-public-key --keyfile "$key" --output /tmp/physio-key.digest >/dev/null
od -An -tx1 -v /tmp/physio-key.digest | tr -d ' \n' >"$out/signing-key.sha256"
echo >>"$out/signing-key.sha256"
sed 's#[^ ]*/##' "$build/flash_args" >"$out/flash_args"
(cd "$out" && sha256sum bootloader.bin partition-table.bin ota_data_initial.bin physio-hub.bin >SHA256SUMS)
