#!/usr/bin/env bash
# Build git-merge.wasm from unmodified Git v2.55.0 xdiff sources.
# Run node build.mjs afterwards to refresh the module and demo.
set -euo pipefail
cd "$(dirname "$0")"

if [ -z "${WASI_SDK:-}" ]; then
  host="$(uname -s)-$(uname -m)"
  case "$host" in
    Darwin-arm64) platform=arm64-macos ;;
    Darwin-x86_64) platform=x86_64-macos ;;
    Linux-arm64|Linux-aarch64) platform=arm64-linux ;;
    Linux-x86_64) platform=x86_64-linux ;;
    *)
      echo "Unsupported platform $host. Set WASI_SDK to a local wasi-sdk directory." >&2
      exit 1
      ;;
  esac

  WASI_VER=35
  WASI_REL="wasi-sdk-${WASI_VER}.0-$platform"
  WASI_SDK="$PWD/vendor/$WASI_REL"
  if [ ! -x "$WASI_SDK/bin/clang" ]; then
    echo "Downloading $WASI_REL..." >&2
    mkdir -p vendor
    curl -fL -o vendor/wasi-sdk.tar.gz \
      "https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-${WASI_VER}/${WASI_REL}.tar.gz"
    tar xzf vendor/wasi-sdk.tar.gz -C vendor
    rm -f vendor/wasi-sdk.tar.gz
  fi
fi

CC="$WASI_SDK/bin/clang"
[ -x "$CC" ] || { echo "clang not found at $CC" >&2; exit 1; }

GIT_XDIFF="$PWD/vendor/git-2.55.0/xdiff"

"$CC" --target=wasm32-wasip1 -O3 -mexec-model=reactor \
  -Isrc/shim -Ivendor/git-2.55.0 \
  src/merge_wasm.c \
  "$GIT_XDIFF"/xdiffi.c \
  "$GIT_XDIFF"/xemit.c \
  "$GIT_XDIFF"/xhistogram.c \
  "$GIT_XDIFF"/xmerge.c \
  "$GIT_XDIFF"/xpatience.c \
  "$GIT_XDIFF"/xprepare.c \
  "$GIT_XDIFF"/xutils.c \
  -Wl,--no-entry -Wl,--export-memory -Wl,--strip-debug \
  -o git-merge.wasm

ls -lh git-merge.wasm
