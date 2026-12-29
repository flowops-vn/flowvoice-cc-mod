<p align="center">
  <img src="assets/flowvoice-banner.png" alt="FlowVoice by FlowOps — Nói là chảy" width="420">
</p>

<p align="center">
  <b>Nói là chảy thành chữ.</b> Voice mode cho Claude Code<br>
  <a href="#cài-đặt">Cài đặt</a> · <a href="#dùng">Dùng</a> · <a href="#sự-cố-thường-gặp">Sự cố</a> · <a href="https://flowops.vn">flowops.vn</a>
</p>

---

Voice mode cho [Claude Code](https://claude.com/claude-code) của [FlowOps](https://flowops.vn): bấm phím, nói, chữ chảy vào ô prompt tại con trỏ, Claude làm việc. Dùng dịch vụ speech-to-text tương thích OpenAI (`POST {base_url}/audio/transcriptions`) — OpenAI Whisper, Groq, máy chủ STT riêng…

```
 ⫽ FLOWVOICE   ● Ghi âm   ✦ haiku  ⚙  ctrl+x v
 ● REC  ▁▂▅▇▆▃▁▂▄▆█▇▅  00:07 · đang nói   ■ Dừng   ✕ Huỷ
 ❝ sửa file register.tsx cho tôi▍
```

---

## Cài đặt

### 1. Yêu cầu

| Thứ cần | Ghi chú | Cài |
| --- | --- | --- |
| macOS | ghi mic qua `avfoundation` của ffmpeg | — |
| Claude Code **2.1.275** trở lên | mod dùng hệ thống plugin mới (hooks module) | `claude update` |
| `ffmpeg` | ghi âm | `brew install ffmpeg` |
| Node.js (tuỳ chọn) | chỉ cần cho nhận biết tiếng nói SAVA | `brew install node` |
| Font Nerd Font / Powerline (khuyên dùng) | để ký tự `` của thanh powerline hiện đúng | `brew install --cask font-jetbrains-mono-nerd-font` rồi chọn font trong terminal |
| Một dịch vụ STT tương thích OpenAI, hoặc TinyASR tại máy ([mục 7](#7-tuỳ-chọn-nhận-dạng-tại-máy--tinyasr-tiếng-việt)) | dịch vụ cần API URL + API key | vd `https://api.openai.com/v1` + model `whisper-1` |

### 2. Cài plugin

Trong Claude Code gõ:

```
/plugin install flowvoice --marketplace flowops-vn/flowvoice-cc-mod
```

Hoặc từ dòng lệnh, hai bước:

```bash
claude plugin marketplace add flowops-vn/flowvoice-cc-mod
claude plugin install flowvoice@flowops-local
```

Khởi động lại Claude Code (hoặc `/reload-plugins`). Thanh FlowVoice hiện ngay trên ô prompt.

### 3. Cho terminal quyền dùng micro

Lần đầu ghi, macOS hỏi quyền micro cho **ứng dụng terminal** (Terminal, iTerm2, Ghostty, Warp, VS Code…) — chọn *Cho phép*. Lỡ bấm từ chối: **System Settings → Privacy & Security → Microphone** → bật cho terminal đó, rồi mở lại terminal.

### 4. Cấu hình STT

Gõ `/flowvoice config` (hoặc bấm `⚙` trên thanh) để mở pane cấu hình:

- **API URL** — vd `https://api.openai.com/v1`
- **API key** — chỉ hiện dạng che, lưu qua stdin, file chmod 600
- **Model STT** — chọn từ `GET /models` của dịch vụ, hoặc gõ tay (vd `whisper-1`)
- **Ngôn ngữ** — vd `vi`; để trống = tự nhận
- **Mic** — chọn thiết bị ghi
- Bấm **Kiểm tra kết nối** để thử.

Cấu hình lưu ở `~/.config/flowvoice/config`, sửa tay cũng được:

```bash
mkdir -p ~/.config/flowvoice
cat > ~/.config/flowvoice/config <<'EOF'
STT_ENGINE=api        # api | local (TinyASR tại máy)
STT_BASE_URL=https://api.openai.com/v1
STT_API_KEY=sk-...
STT_MODEL=whisper-1
STT_LANGUAGE=vi
STT_MIC=:0
STT_MAX_SECONDS=300
STT_VAD=sava          # sava | off
STT_VAD_MODEL=q8      # q8 | q4 | fp32
STT_AUTO_STOP=2       # giây im lặng rồi tự dừng; 0 = tắt
STT_HOTKEY='ctrl+x v' # phím tắt; off = tắt
EOF
chmod 600 ~/.config/flowvoice/config
```

Xem danh sách mic: `ffmpeg -f avfoundation -list_devices true -i ""` — `STT_MIC=:<số>` là thiết bị âm thanh thứ `<số>`.

### 5. Phím tắt

Mặc định **`ctrl+x v`** (bấm `ctrl+x`, thả, rồi `v`) — plugin tự bắt phím ở ô prompt, không cần sửa `keybindings.json`, chạy trên mọi terminal.

Đổi phím: `/flowvoice config` → dòng **Phím tắt** → `Enter` rồi **bấm luôn tổ hợp muốn dùng** (vd `ctrl+alt+v`, hoặc `ctrl+x` rồi `v`); `Esc` huỷ, `←→` chọn nhanh preset. Hoặc `STT_HOTKEY` trong file config.

| Giá trị | Ghi chú |
| --- | --- |
| `ctrl+x v` | mặc định, chord sau `ctrl+x`; chữ cái/số bất kỳ: `ctrl+x r`… |
| `ctrl+alt+v`, `alt+v`, `ctrl+alt+r`… | cần ctrl/alt + một chữ/số; macOS phải bật **Option as Meta** (Terminal: Settings → Profiles → Keyboard; iTerm2: Profiles → Keys → Left Option = Esc+) |
| `off` | tắt phím tắt, chỉ dùng `/flowvoice` hoặc nút `● Ghi âm` |

Phím Claude Code đã gán sẵn (`ctrl+o`, `ctrl+r`, `ctrl+v`…) thì engine giữ, không tới plugin — chọn phím khác.

### 6. (Tuỳ chọn) Nhận biết tiếng nói — Inworld SAVA

Cài một lần (~80 MB, vào `~/.config/flowvoice/vad/`, cần Node.js): `/flowvoice config` → dòng *Nhận biết tiếng nói* → Enter. Hoặc từ dòng lệnh:

```bash
bash ~/.claude/plugins/cache/flowops-local/flowvoice/*/scripts/voice.sh vad-setup
```

Chưa cài / tắt ⇒ cắt đoạn theo âm lượng.

### 7. (Tuỳ chọn) Nhận dạng tại máy — TinyASR tiếng Việt

Không cần API key, âm thanh không rời máy (bước ✦ sửa lỗi vẫn gửi *chữ* cho Claude; tắt được). Chỉ tiếng Việt.

`/flowvoice config` → **Nguồn** → *Tại máy* → Enter: tải model một lần (~35 MB) vào `~/.config/flowvoice/tinyasr`. Cần máy Mac chip Apple, macOS 15 trở lên; không phải cài thêm gì. Hoặc đặt `STT_ENGINE=local` trong file config rồi:

```bash
bash ~/.claude/plugins/cache/flowops-local/flowvoice/*/scripts/voice.sh local-setup
```

- Model là bản FlowOps fine-tune từ TinyASR tiếng Việt, INT4, tải từ [release `tinyasr-vi-1`](https://github.com/flowops-vn/flowvoice-cc-mod/releases/tag/tinyasr-vi-1). Muốn dùng file `.tzf` khác: `local-setup <đường dẫn>`.
- Chạy trên CPU, mỗi đoạn một lần rồi thoát: không có tiến trình nền, lúc rảnh không tốn RAM.
- Phần nhận dạng là [TinyASR](https://github.com/dkaraush/tinyasr) viết lại bằng [Blood](https://blood-lang.org), build sẵn trong plugin (`scripts/tinyasr/flowvoice-tinyasr`, ~600 KB). Sửa mã trong `scripts/tinyasr/src` thì chạy `scripts/tinyasr/build.sh`.
- `scripts/tinyasr` và model dùng giấy phép [GPL-3.0](scripts/tinyasr/LICENSE) như TinyASR gốc, và chạy thành tiến trình riêng.

### Cập nhật · gỡ

```bash
claude plugin marketplace update flowops-local
claude plugin update flowvoice@flowops-local    # rồi khởi động lại Claude Code
claude plugin uninstall flowvoice@flowops-local
```

Gỡ hẳn cấu hình: `rm -rf ~/.config/flowvoice`.

---

## Dùng

- `/flowvoice` (hoặc phím tắt, mặc định `ctrl+x v`; tên cũ `/stt`): bắt đầu ghi; gọi lại để dừng, gửi STT và chèn chữ vào ô prompt tại con trỏ. `/flowvoice cancel` huỷ.
- Thanh powerline bấm chuột được: `● Ghi âm` · `■ Dừng` (dừng & chèn) · `✕ Huỷ` · `✦ haiku` (bật/tắt sửa lỗi) · `⚙` (cấu hình). Trạng thái: `⫽ FLOWVOICE` (chờ) → `● REC` + sóng âm + đồng hồ → `⠋ STT` → `✦ HAIKU` → `✓ ĐÃ CHÈN` / `✗ LỖI`.
- **Chế độ stream** (mặc định): cắt đoạn ở chỗ ngừng nói (~0,6 giây) và nhận dạng từng đoạn; chữ hiện dần dưới thanh. Dừng thì chỉ chờ đoạn cuối. `/flowvoice mode` đổi sang **batch** (nói xong mới nhận dạng cả bài).
- **Sửa lỗi bằng Claude** (mặc định bật): sau STT, gọi `haiku` qua chính tài khoản của session để sửa từ nghe nhầm theo ngữ cảnh — tin nhắn gần đây, file/lệnh vừa dùng, tên dự án/branch/package, đầu `CLAUDE.md`, và glossary (`~/.config/flowvoice/glossary.txt` toàn cục, `.claude/voice-glossary.txt` của dự án — mỗi dòng một từ/cụm). Model lỗi hoặc lạc đề thì chèn nguyên văn STT. `/flowvoice refine` bật/tắt.
- **SAVA**: cắt đoạn theo tiếng người thay vì âm lượng ⇒ tiếng quạt/gõ phím không bị gửi STT; không ai nói thì không gọi STT. **Tự dừng khi nói xong**: SAVA báo hết lượt nói *và* im lặng đủ `STT_AUTO_STOP` giây (mặc định 2) ⇒ tự dừng + chèn; ngắt giữa câu (SAVA chưa thấy hết lượt) cần im gấp đôi.

## Sự cố thường gặp

| Triệu chứng | Cách xử lý |
| --- | --- |
| `Không thấy ffmpeg` | `brew install ffmpeg`, mở lại terminal |
| Ghi xong không có chữ / file rỗng | chưa cấp quyền micro cho terminal (bước 3), hoặc sai `STT_MIC` |
| `✗ LỖI` 401/403 | sai API key / URL — `/flowvoice config` → Kiểm tra kết nối |
| Thanh hiện ô vuông thay mũi tên | terminal chưa dùng Nerd Font |
| Không thấy thanh | Claude Code cũ hơn 2.1.275, hoặc chưa khởi động lại sau khi cài |
| Phím tắt không ăn | phím có `alt` cần bật "Option as Meta"; phím trùng phím Claude Code đã gán ⇒ đổi trong `/flowvoice config` (bước 5) |

## Phát triển

```bash
git clone git@github.com:flowops-vn/flowvoice-cc-mod.git
claude --plugin-dir ./flowvoice-cc-mod        # chạy session với bản đang sửa
claude plugin validate ./flowvoice-cc-mod
claude plugin test ./flowvoice-cc-mod
```

---
© FlowOps — Công ty CP Công nghệ FlowOps · https://flowops.vn. Giấy phép [Apache 2.0](LICENSE), riêng `scripts/tinyasr` là [GPL-3.0](scripts/tinyasr/LICENSE). Phần VAD dùng mã [inworld-sava-web](https://github.com/vpalmisano/inworld-sava-web) (ISC) và model Inworld SAVA.
