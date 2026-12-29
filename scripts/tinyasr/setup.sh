#!/bin/bash
# setup.sh <file chạy> <thư mục model> [<vi.tzf>] — cài model TinyASR tiếng Việt: tải bản fine-tune của FlowOps
# (hoặc dùng file đưa vào), nạp thử rồi mới thay bản đang dùng.
set -euo pipefail
bin="$1"; out="$2"; weights="${3:-}"
url=https://github.com/flowops-vn/flowvoice-cc-mod/releases/download/tinyasr-vi-1/tinyasr-vi-flowops.tzf.gz
sha=021824fda041a2f0d8207ded65a35a2e2526d33299ca0203f150b2e09cc097c7   # của file đã giải nén
[ "$(uname -m)" = arm64 ] && [ "$(sw_vers -productVersion | cut -d. -f1)" -ge 15 ] \
  || { echo "Nhận dạng tại máy cần chip Apple và macOS 15 trở lên" >&2; exit 2; }

mkdir -p "$out"; chmod 700 "$out"
tmp="$(mktemp -d "$out/setup.XXXXXX")"; trap 'rm -rf "$tmp"' EXIT
if [ -n "$weights" ]; then
  cp "$weights" "$tmp/vi.tzf" || { echo "Không đọc được $weights" >&2; exit 2; }
else
  curl -fsSL --retry 2 "$url" | gunzip >"$tmp/vi.tzf" || { echo "Tải model lỗi: $url" >&2; exit 3; }
  [ "$(shasum -a 256 "$tmp/vi.tzf" | cut -d' ' -f1)" = "$sha" ] || { echo "Model tải về sai mã kiểm tra" >&2; exit 3; }
fi
"$bin" "$tmp/vi.tzf" </dev/null >/dev/null
mv -f "$tmp/vi.tzf" "$out/vi.tzf"
rm -f "$out/flowvoice-tinyasr" "$out/silero_vad.onnx" "$out/LICENSE"   # của bản 1.4.0 (build bằng Rust)
echo "vi.tzf · $(du -h "$out/vi.tzf" | cut -f1 | tr -d ' ')"
