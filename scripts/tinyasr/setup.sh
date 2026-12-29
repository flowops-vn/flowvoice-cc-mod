#!/bin/bash
# setup.sh <thư mục đích> [<vi.tzf>] — cài TinyASR tiếng Việt: tải bản fine-tune của FlowOps (hoặc dùng file đưa vào),
# tải mã TinyASR gốc ở một commit cố định rồi build bằng Rust.
# TinyASR và weight dùng GPL-3.0: chạy thành tiến trình riêng, không nằm trong repo này (Apache-2.0).
set -euo pipefail
out="$1"; weights="${2:-}"
weights_url=https://github.com/flowops-vn/flowvoice-cc-mod/releases/download/tinyasr-vi-1/tinyasr-vi-flowops.tzf.gz
weights_sha=021824fda041a2f0d8207ded65a35a2e2526d33299ca0203f150b2e09cc097c7   # của file đã giải nén
source_url=https://github.com/dkaraush/tinyasr.git
source_commit=39021c5372df3d311c9968583c60331e03ab097b
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cargo="$(command -v cargo || echo "$HOME/.cargo/bin/cargo")"
[ -x "$cargo" ] || { echo "Cần Rust để build: https://rustup.rs" >&2; exit 2; }

mkdir -p "$out"; chmod 700 "$out"
tmp="$(mktemp -d "$out/build.XXXXXX")"; trap 'rm -rf "$tmp"' EXIT

if [ -n "$weights" ]; then
  cp "$weights" "$tmp/vi.tzf" || { echo "Không đọc được $weights" >&2; exit 2; }
else
  curl -fsSL --retry 2 "$weights_url" | gunzip >"$tmp/vi.tzf" || { echo "Tải model lỗi: $weights_url" >&2; exit 3; }
  [ "$(shasum -a 256 "$tmp/vi.tzf" | cut -d' ' -f1)" = "$weights_sha" ] || { echo "Model tải về sai mã kiểm tra" >&2; exit 3; }
fi

# Chỉ lấy mã + VAD; model các ngôn ngữ khác trong repo gốc nặng hơn 1 GB.
src="$tmp/src"
git init -q "$src"
git -C "$src" remote add origin "$source_url"
git -C "$src" sparse-checkout set --no-cone /Cargo.toml /LICENSE /README.md /src/ /models/silero_vad.onnx.gz
{ git -C "$src" fetch -q --depth 1 --filter=blob:none origin "$source_commit" && git -C "$src" checkout -q FETCH_HEAD; } >&2 \
  || { echo "Tải mã TinyASR lỗi: $source_url" >&2; exit 3; }
gunzip -c "$src/models/silero_vad.onnx.gz" >"$tmp/silero_vad.onnx"

cat "$here/bridge.rs" >>"$src/src/lib.rs"
mkdir "$src/examples"; cp "$here/main.rs" "$src/examples/flowvoice-tinyasr.rs"
CARGO_TARGET_DIR="$tmp/target" "$cargo" build -q --release --example flowvoice-tinyasr --manifest-path "$src/Cargo.toml" >&2
mv "$tmp/target/release/examples/flowvoice-tinyasr" "$src/LICENSE" "$tmp/"
"$tmp/flowvoice-tinyasr" </dev/null >/dev/null   # nạp thử model trước khi thay bản đang dùng
for f in vi.tzf silero_vad.onnx LICENSE flowvoice-tinyasr; do mv -f "$tmp/$f" "$out/$f"; done
echo "vi.tzf · $(du -h "$out/vi.tzf" | cut -f1 | tr -d ' ')"
