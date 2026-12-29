#!/bin/bash
# build.sh — build lại flowvoice-tinyasr từ src/ (chỉ người sửa mã cần chạy; user dùng file đã build sẵn).
# Cần Blood 0.0.26 (https://blood-lang.org) và Xcode Command Line Tools. Ra bản arm64 cho mọi chip Apple, macOS 15+.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/src"
blood="$(command -v blood || echo "$HOME/.blood/bin/blood")"
"$blood" check
"$blood" build --opt 3 -o ../flowvoice-tinyasr
