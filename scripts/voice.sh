#!/bin/bash
# voice.sh record|halt|segment|stop|cancel|cleanup|context|getconf|setconf|models|mics|vad-setup|local-setup|local-check — ghi mic (ffmpeg avfoundation) + nhận dạng: STT tương thích OpenAI, hoặc TinyASR tại máy.
# Cấu hình: ~/.config/flowvoice/config (chmod 600)
#   STT_ENGINE=api           # api | local — local: TinyASR tiếng Việt chạy tại máy, âm thanh không rời máy
#   STT_BASE_URL=https://stt.flowops.vn/v1
#   STT_API_KEY=sk-...
#   STT_MODEL=cohere-transcribe-2.0-nano
#   STT_LANGUAGE=vi          # tuỳ chọn
#   STT_MIC=:0               # thiết bị avfoundation
#   STT_MAX_SECONDS=300
#   STT_VAD=sava             # sava | off — Inworld SAVA (ONNX) nhận biết tiếng nói + hết lượt nói
#   STT_VAD_MODEL=q8         # q8 | q4 | fp32
#   STT_AUTO_STOP=2          # giây im lặng sau tiếng nói cuối thì tự dừng + chèn (SAVA báo hết lượt;
#                            # ngắt giữa câu cần gấp đôi); 0 = tắt
#   STT_HOTKEY='ctrl+x v'    # phím tắt bật/tắt ghi (mod tự bắt): ctrl+x v | ctrl+alt+v | alt+v | off
set -u
CONF="${HOME}/.config/flowvoice/config"
[ -f "$CONF" ] && . "$CONF"
: "${STT_ENGINE:=api}" "${STT_BASE_URL:=https://api.openai.com/v1}" "${STT_MODEL:=whisper-1}" "${STT_LANGUAGE:=}"
: "${STT_MIC:=:0}" "${STT_MAX_SECONDS:=300}" "${STT_VAD:=sava}" "${STT_VAD_MODEL:=q8}" "${STT_AUTO_STOP:=2}"
: "${STT_HOTKEY=ctrl+x v}"   # rỗng / off = tắt phím tắt
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VAD_HOME="${HOME}/.config/flowvoice/vad"
NODE="$(command -v node || echo /opt/homebrew/bin/node)"
vad_file() { [ "$STT_VAD_MODEL" = fp32 ] && echo sava.onnx || echo "sava-$STT_VAD_MODEL.onnx"; }
vad_ready() {
  [ "$STT_VAD" != off ] && [ -x "$NODE" ] && [ -d "$VAD_HOME/node_modules/onnxruntime-node" ] \
    && [ -s "$VAD_HOME/models/sava.json" ] && [ -s "$VAD_HOME/models/$(vad_file)" ]
}
FFMPEG="$(command -v ffmpeg || echo /opt/homebrew/bin/ffmpeg)"
RUN="${TMPDIR:-/tmp}/flowvoice-$(id -u)"
mkdir -p "$RUN"; chmod 700 "$RUN"
# TinyASR tại máy (scripts/tinyasr): mỗi đoạn chạy một lần rồi thoát.
LOCAL="$HERE/tinyasr/flowvoice-tinyasr"; LOCAL_HOME="${HOME}/.config/flowvoice/tinyasr"; LOCAL_MODEL="$LOCAL_HOME/vi.tzf"
local_ready() { [ -x "$LOCAL" ] && [ -s "$LOCAL_MODEL" ]; }
AUDIO="$RUN/rec.mp3"; PID="$RUN/ffmpeg.pid"; LOG="$RUN/ffmpeg.log"

stop_ffmpeg() {
  [ -f "$PID" ] || return 1
  p=$(cat "$PID"); rm -f "$PID"
  kill -INT "$p" 2>/dev/null
  for _ in $(seq 1 50); do kill -0 "$p" 2>/dev/null || return 0; sleep 0.1; done
  kill -KILL "$p" 2>/dev/null; return 0
}

# transcribe_local <file> [<giây bắt đầu>] [<thời lượng>] — giải nén ra PCM cho TinyASR; in chữ.
transcribe_local() {
  local_ready || { echo "Chưa cài TinyASR — /flowvoice config → Nguồn → Enter" >&2; return 6; }
  "$FFMPEG" -nostdin -loglevel error -ss "${2:-0}" ${3:+-t "$3"} -i "$1" -ac 1 -ar 16000 -f f32le pipe:1 2>/dev/null | "$LOCAL" "$LOCAL_MODEL"
}

transcribe_file() {
  [ "$STT_ENGINE" = local ] && { transcribe_local "$1"; return; }
  [ -n "${STT_API_KEY:-}" ] || { echo "Thiếu STT_API_KEY trong $CONF" >&2; return 6; }
  local args=(-sS --max-time 120 -H @- -F "model=$STT_MODEL" -F "file=@$1" -F response_format=json)
  [ -n "$STT_LANGUAGE" ] && args+=(-F "language=$STT_LANGUAGE")
  [ -n "${2:-}" ] && args+=(--form-string "prompt=$2")
  local out code body
  out=$(printf 'Authorization: Bearer %s\n' "$STT_API_KEY" | curl "${args[@]}" -w '\n%{http_code}' "${STT_BASE_URL%/}/audio/transcriptions")
  code=${out##*$'\n'}; body=${out%$'\n'*}
  [ "$code" = 200 ] || { echo "STT lỗi HTTP $code: $body" >&2; return 7; }
  printf '%s' "$body" | /usr/bin/python3 -I -c 'import sys,json; sys.stdout.write(json.load(sys.stdin).get("text","").strip())'
}

case "${1:-}" in
  record)
    # Chạy tiền cảnh (module spawn): ghi mp3 + in mức RMS (dB) ra stdout ~12 lần/giây.
    [ -x "$FFMPEG" ] || { echo "Không thấy ffmpeg (brew install ffmpeg)" >&2; exit 2; }
    stop_ffmpeg >/dev/null 2>&1; rm -f "$AUDIO"
    echo $$ >"$PID"
    if vad_ready; then
      # Hai nhánh: mp3 để gửi STT + PCM 16 kHz qua stdout sang sidecar SAVA (in F/O/T).
      exec "$FFMPEG" -nostdin -y -loglevel error -f avfoundation -i "$STT_MIC" -t "$STT_MAX_SECONDS" \
        -filter_complex "[0:a]aformat=channel_layouts=mono,aresample=16000,asplit=2[rec][mon]" \
        -map "[rec]" -b:a 32k -flush_packets 1 "$AUDIO" \
        -map "[mon]" -f s16le -ac 1 -ar 16000 -flush_packets 1 pipe:1 \
        > >(VAD_HOME="$VAD_HOME" VAD_MODEL="$STT_VAD_MODEL" exec "$NODE" "$HERE/vad/vad.mjs" 2>>"$LOG")
    fi
    exec "$FFMPEG" -nostdin -y -loglevel error -f avfoundation -i "$STT_MIC" -t "$STT_MAX_SECONDS" \
      -filter_complex "[0:a]aformat=channel_layouts=mono,aresample=16000,asplit=2[rec][mon];[mon]asetnsamples=n=1280:p=0,astats=metadata=1:reset=1,ametadata=mode=print:key=lavfi.astats.Overall.RMS_level:file=/dev/stdout:direct=1,anullsink" \
      -map "[rec]" -b:a 32k -flush_packets 1 "$AUDIO" ;;
  cancel)
    stop_ffmpeg; rm -f "$AUDIO"; echo cancelled ;;
  halt)
    stop_ffmpeg; echo halted ;;
  segment)
    # segment <giây bắt đầu> [<thời lượng>] [<prompt>] — cắt từ file đang ghi (có thể còn
    # đang lớn dần) rồi nhận dạng; in chữ.
    [ -s "$AUDIO" ] || { echo "Chưa có âm thanh" >&2; exit 5; }
    [ "$STT_ENGINE" = local ] && { transcribe_local "$AUDIO" "${2:-0}" "${3:-}"; exit; }
    seg="$RUN/seg-$$.mp3"
    "$FFMPEG" -nostdin -y -loglevel error -ss "${2:-0}" ${3:+-t "$3"} -i "$AUDIO" -c copy "$seg" 2>/dev/null
    [ -s "$seg" ] || { rm -f "$seg"; exit 0; }
    transcribe_file "$seg" "${4:-}"; rc=$?; rm -f "$seg"; exit $rc ;;
  stop)
    stop_ffmpeg || { echo "Chưa ghi âm" >&2; exit 4; }
    [ -s "$AUDIO" ] || { echo "Không có âm thanh ($(tail -n 3 "$LOG"))" >&2; exit 5; }
    transcribe_file "$AUDIO" ""; rc=$?; rm -f "$AUDIO"; exit $rc ;;
  context)
    # Ngữ cảnh dự án cho bước sửa lỗi: tên thư mục, branch, package, thư mục con,
    # glossary (toàn cục + dự án), đầu CLAUDE.md / README.
    echo "Dự án: $(basename "$PWD")"
    b=$(git branch --show-current 2>/dev/null); [ -n "$b" ] && echo "Branch: $b"
    [ -f package.json ] && /usr/bin/python3 -I -c 'import json;d=json.load(open("package.json"));print("package:",d.get("name",""),"·",", ".join(list((d.get("dependencies") or {}).keys())[:40]))' 2>/dev/null
    echo "Thư mục: $(ls -1 2>/dev/null | head -50 | tr '\n' ' ')"
    [ -d apps ] && echo "apps/: $(ls -1 apps | tr '\n' ' ')"
    [ -d packages ] && echo "packages/: $(ls -1 packages | tr '\n' ' ')"
    for f in "$HOME/.config/flowvoice/glossary.txt" ".claude/voice-glossary.txt"; do
      [ -f "$f" ] && { echo "--- Từ vựng ($f):"; head -c 3000 "$f"; echo; }
    done
    if [ -f CLAUDE.md ]; then echo "--- CLAUDE.md:"; head -c 2500 CLAUDE.md; echo
    elif [ -f README.md ]; then echo "--- README.md:"; head -c 1500 README.md; echo; fi ;;
  getconf)
    # JSON cấu hình cho pane; khoá chỉ trả dạng che.
    STT_API_KEY="${STT_API_KEY:-}" STT_BASE_URL="$STT_BASE_URL" STT_MODEL="$STT_MODEL" STT_LANGUAGE="$STT_LANGUAGE" \
    STT_MIC="$STT_MIC" STT_MAX_SECONDS="$STT_MAX_SECONDS" STT_REFINE_MODEL="${STT_REFINE_MODEL:-haiku}" \
    STT_VAD="$STT_VAD" STT_VAD_MODEL="$STT_VAD_MODEL" STT_AUTO_STOP="$STT_AUTO_STOP" STT_HOTKEY="$STT_HOTKEY" VAD_READY="$(vad_ready && echo 1 || echo 0)" \
    STT_ENGINE="$STT_ENGINE" LOCAL_READY="$(local_ready && echo 1 || echo 0)" \
    /usr/bin/python3 -I -c '
import os, json
k = os.environ["STT_API_KEY"]
mask = (k[:6] + "…" + k[-4:]) if len(k) > 12 else ("đã đặt" if k else "")
print(json.dumps({"baseUrl": os.environ["STT_BASE_URL"], "model": os.environ["STT_MODEL"],
  "language": os.environ["STT_LANGUAGE"], "mic": os.environ["STT_MIC"],
  "maxSeconds": os.environ["STT_MAX_SECONDS"], "refineModel": os.environ["STT_REFINE_MODEL"],
  "keyMask": mask, "vad": os.environ["STT_VAD"], "vadModel": os.environ["STT_VAD_MODEL"],
  "autoStop": os.environ["STT_AUTO_STOP"], "hotkey": os.environ["STT_HOTKEY"], "vadReady": os.environ["VAD_READY"],
  "engine": os.environ["STT_ENGINE"], "localReady": os.environ["LOCAL_READY"]}, ensure_ascii=False))' ;;
  setconf)
    # setconf KEY VALUE — chỉ các khoá cho phép; ghi KEY='value' (quote an toàn), chmod 600.
    case "${2:-}" in STT_ENGINE|STT_BASE_URL|STT_API_KEY|STT_MODEL|STT_LANGUAGE|STT_MIC|STT_MAX_SECONDS|STT_REFINE_MODEL|STT_VAD|STT_VAD_MODEL|STT_AUTO_STOP|STT_HOTKEY) ;; *) echo "Khoá không hợp lệ: ${2:-}" >&2; exit 2 ;; esac
    mkdir -p "$(dirname "$CONF")"; touch "$CONF"; chmod 600 "$CONF"
    v="${3:-}"; [ "$v" = "-" ] && v=$(cat)   # "-" ⇒ đọc giá trị từ stdin (khoá API không lộ trên argv)
    CONF="$CONF" K="$2" V="$v" /usr/bin/python3 -I -c '
import os, re
p, k, v = os.environ["CONF"], os.environ["K"], os.environ["V"].strip()
if "\n" in v: raise SystemExit("giá trị có xuống dòng")
line = k + "=" + "\x27" + v.replace("\x27", "\x27\"\x27\"\x27") + "\x27"
rows = open(p).read().splitlines()
out, done = [], False
for r in rows:
    if re.match(r"\s*" + k + r"=", r):
        if not done: out.append(line); done = True
    else: out.append(r)
if not done: out.append(line)
open(p, "w").write("\n".join(out) + "\n")
print("ok")' ;;
  models)
    # Danh sách model của server STT (GET /models), mỗi dòng một id.
    [ -n "${STT_API_KEY:-}" ] || { echo "Thiếu STT_API_KEY" >&2; exit 6; }
    out=$(printf 'Authorization: Bearer %s\n' "$STT_API_KEY" | curl -sS --max-time 10 -H @- -w '\n%{http_code} %{time_total}' "${STT_BASE_URL%/}/models")
    meta=${out##*$'\n'}; body=${out%$'\n'*}; code=${meta%% *}
    [ "$code" = 200 ] || { echo "HTTP $code: $(printf '%s' "$body" | head -c 200)" >&2; exit 7; }
    echo "#time ${meta#* }"
    printf '%s' "$body" | /usr/bin/python3 -I -c 'import sys,json; [print(m.get("id","")) for m in json.load(sys.stdin).get("data",[])]' ;;
  mics)
    # Thiết bị ghi âm avfoundation: ":idx<TAB>tên"
    "$FFMPEG" -hide_banner -f avfoundation -list_devices true -i "" 2>&1 | awk '/audio devices/{a=1;next} a && /\[[0-9]+\]/{ if (match($0, /\] \[[0-9]+\] /)) { s=substr($0, RSTART+3, RLENGTH-5); n=substr($0, RSTART+RLENGTH); print ":" s "\t" n } }' ;;
  vad-setup)
    # Cài runtime VAD: onnxruntime-node (chỉ giữ bản macOS) + model SAVA ONNX từ Hugging Face.
    [ -x "$NODE" ] || { echo "Cần Node.js (brew install node)" >&2; exit 2; }
    mkdir -p "$VAD_HOME/models" && cd "$VAD_HOME" || exit 2
    [ -f package.json ] || echo '{"name":"flowvoice-vad","private":true,"type":"module"}' > package.json
    if [ ! -d node_modules/onnxruntime-node ]; then
      npm i -s --no-audit --no-fund onnxruntime-node@1.22.0 >&2 || { echo "npm install lỗi" >&2; exit 3; }
      for b in node_modules/onnxruntime-node/bin/napi-v*; do rm -rf "$b/linux" "$b/win32"; done
    fi
    base=https://huggingface.co/vpalmisano/inworld-sava-web/resolve/main
    for f in sava.json "$(vad_file)"; do
      [ -s "models/$f" ] || curl -fsSL -o "models/$f.part" "$base/$f" && mv -f "models/$f.part" "models/$f" 2>/dev/null
      [ -s "models/$f" ] || { echo "Tải $f lỗi" >&2; exit 4; }
    done
    echo "ok $(vad_file)" ;;
  local-setup)
    # Tải model TinyASR tiếng Việt (bản fine-tune của FlowOps): local-setup [<vi.tzf khác>]
    exec /bin/bash "$HERE/tinyasr/setup.sh" "$LOCAL" "$LOCAL_HOME" "${2:-}" ;;
  local-check)
    local_ready || { echo "Chưa cài TinyASR" >&2; exit 6; }
    "$LOCAL" "$LOCAL_MODEL" </dev/null >/dev/null && echo "vi.tzf" ;;
  cleanup)
    rm -f "$AUDIO" "$RUN"/seg-*.mp3; echo ok ;;
  *) echo "usage: voice.sh record|halt|segment|stop|cancel|cleanup|context|getconf|setconf|models|mics|vad-setup|local-setup|local-check" >&2; exit 1 ;;
esac
