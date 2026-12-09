// Sidecar VAD cho FlowVoice — Inworld SAVA (VAD + hết lượt nói) qua ONNX Runtime.
// Đọc PCM s16le 16 kHz mono từ stdin, mỗi khung 40 ms: đặc trưng log-mel
// (features.mjs) → model → luật chia lượt (policy.mjs). In mỗi dòng một sự kiện:
//
//   READY <giây nạp> <tên model>
//   F <dB rms> <p_speech> <p_turn>                   mỗi 80 ms (gộp 2 khung: max)
//   O <giây bắt đầu>                                 mở một lượt nói (đã gồm pre-roll)
//   T <giây đầu> <giây cuối> <turn|silence|end> <kept 0|1>   đóng một lượt nói
//
// features.mjs / policy.mjs biên dịch từ github.com/vpalmisano/inworld-sava-web
// (ISC; luật chia lượt theo segmenter.py của Inworld AI, Apache-2.0).
// Runtime (onnxruntime-node + model) ở VAD_HOME (mặc định ~/.config/flowvoice/vad).
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { FRAME_SAMPLES, SavaFeatures } from './features.mjs'
import { TurnSegmenter } from './policy.mjs'

const home = process.env.VAD_HOME || join(homedir(), '.config/flowvoice/vad')
const variant = process.env.VAD_MODEL || 'q8'
const file = variant === 'fp32' ? 'sava.onnx' : `sava-${variant}.onnx`
const t0 = performance.now()
const ort = createRequire(join(home, 'package.json'))('onnxruntime-node')
const manifest = JSON.parse(readFileSync(join(home, 'models/sava.json'), 'utf8'))
const session = await ort.InferenceSession.create(join(home, 'models', file), {
  executionProviders: ['cpu'],
  intraOpNumThreads: 1,
})
let states = {}
for (const s of manifest.states) {
  const size = s.shape.reduce((a, b) => a * b, 1)
  states[s.input] =
    s.dtype === 'int64'
      ? new ort.Tensor('int64', new BigInt64Array(size), s.shape)
      : new ort.Tensor('float32', new Float32Array(size), s.shape)
}
const LAG = 3
const features = new SavaFeatures()
const segmenter = new TurnSegmenter(LAG)
const out = (line) => process.stdout.write(line + '\n')
out(`READY ${((performance.now() - t0) / 1000).toFixed(2)} ${file}`)

let index = 0
let pair = []
let wasOpen = false
const dbOf = new Map()

async function step(samples) {
  const mel = features.extract(samples)
  const r = await session.run({
    samples: new ort.Tensor('float32', samples, [1, 1, FRAME_SAMPLES]),
    mel: new ort.Tensor('float32', mel, [1, 1, 512]),
    ...states,
  })
  const next = {}
  for (const s of manifest.states) next[s.input] = r[s.output]
  states = next
  const speech = Number(r.speech.data[0])
  const turn = Number(r.turn.data[0])
  const i = index++
  pair.push([dbOf.get(i) ?? -90, speech, turn])
  dbOf.delete(i)
  if (pair.length === 2) {
    const m = (k) => Math.max(pair[0][k], pair[1][k])
    out(`F ${m(0).toFixed(1)} ${m(1).toFixed(3)} ${m(2).toFixed(3)}`)
    pair = []
  }
  for (const t of segmenter.feed({ first: i, speech: [speech], turn: [turn] })) {
    out(`T ${t.startSeconds.toFixed(2)} ${t.endSeconds.toFixed(2)} ${t.reason} ${t.kept ? 1 : 0}`)
    wasOpen = false
  }
  if (segmenter.open && !wasOpen) {
    out(`O ${(Math.max(0, i - LAG - 20) * 0.04).toFixed(2)}`) // pre-roll 800 ms như policy
    wasOpen = true
  }
}

// Đọc stdin theo khung 640 mẫu; xử lý tuần tự (model có trạng thái).
let carry = Buffer.alloc(0)
let chain = Promise.resolve()
let fed = 0
function pushFrame(buf) {
  const pcm = new Float32Array(FRAME_SAMPLES)
  let sum = 0
  for (let k = 0; k < FRAME_SAMPLES; k++) {
    const v = buf.readInt16LE(k * 2) / 32768
    pcm[k] = v
    sum += v * v
  }
  const rms = Math.sqrt(sum / FRAME_SAMPLES)
  dbOf.set(fed++, rms > 1e-9 ? 20 * Math.log10(rms) : -90)
  chain = chain.then(() => step(pcm))
}
process.stdin.on('data', (chunk) => {
  carry = carry.length ? Buffer.concat([carry, chunk]) : chunk
  const bytes = FRAME_SAMPLES * 2
  let off = 0
  for (; off + bytes <= carry.length; off += bytes) pushFrame(carry.subarray(off, off + bytes))
  carry = carry.subarray(off)
})
process.stdin.on('end', async () => {
  if (carry.length >= 2) {
    const pad = Buffer.alloc(FRAME_SAMPLES * 2)
    carry.copy(pad, 0, 0, carry.length - (carry.length % 2))
    pushFrame(pad)
  }
  for (let k = 0; k < LAG; k++) pushFrame(Buffer.alloc(FRAME_SAMPLES * 2)) // xả lookahead
  await chain
  for (const t of segmenter.finish())
    out(`T ${t.startSeconds.toFixed(2)} ${t.endSeconds.toFixed(2)} ${t.reason} ${t.kept ? 1 : 0}`)
  // onnxruntime-node trên macOS văng lỗi mutex khi huỷ tĩnh lúc thoát ⇒ xả stdout
  // rồi tự kết thúc cứng (mọi sự kiện đã in xong).
  process.stdout.write('', () => process.kill(process.pid, 'SIGKILL'))
})
