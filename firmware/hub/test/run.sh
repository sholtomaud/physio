#!/bin/sh
# Builds and runs the firmware's host tests with the host C compiler
# (make firmware-test, and CI). Run from firmware/hub or the repository root.
set -eu
cd "$(dirname "$0")/.."
mkdir -p build-host
CFLAGS="-std=c11 -Wall -Wextra -Werror -Imain"
cc $CFLAGS main/protocol.c test/host_test.c -o build-host/host_test
cc $CFLAGS main/protocol.c main/sha256.c main/rx.c main/ota.c test/ota_test.c -o build-host/ota_test
build-host/host_test
build-host/ota_test
