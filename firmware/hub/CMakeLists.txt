# physio sensor hub firmware (ESP-IDF). Build with `make firmware` from the
# repository root, which runs `idf.py build` in the pinned ESP-IDF image
# (docs/adr/0003-firmware-toolchain.md).
cmake_minimum_required(VERSION 3.22)
# Fixed, so the image does not depend on git state (reproducible builds).
set(PROJECT_VER "0.3.0")
include($ENV{IDF_PATH}/tools/cmake/project.cmake)
project(physio-hub)
