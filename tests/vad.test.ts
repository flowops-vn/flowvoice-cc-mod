import { expect, mock, test } from 'claude-code/testing'

const ok = (stdout = '') => ({ value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
const CONF = JSON.stringify({ baseUrl: 'https://x/v1', model: 'm', language: 'vi', mic: ':0', maxSeconds: '300', refineModel: 'haiku', keyMask: '', vad: 'sava', vadModel: 'q8', autoStop: '2', vadReady: '1' })
const F = (speech: number, n: number) => Array(n).fill(`F -30.0 ${speech} 0.1\n`).join('')

function setup(on: any, lines: string[]) {
  const calls: string[][] = []
  const state = { filled: '' }
  let halt: () => void = () => {}
  const halted = new Promise<void>(r => (halt = r))
  on('command.register', () => ({ value: { command: 'flowvoice' } }))
  mock.store(on)
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_ROOT: '/mod' } }))
  on('prompt.read', () => ({ value: { text: '', cursor: 0 } }))
  on('prompt.fill', (_: any, e: any) => {
    state.filled = e.text
    return { isFilled: true }
  })
  on('process.spawn', async function* () {
    for (const text of lines) yield { stream: 'stdout', text }
    await halted
    return { value: { code: 0, signal: null } }
  } as any)
  on('process.run', (_: any, e: any) => {
    const args: string[] = e.argv.slice(2)
    calls.push(args)
    if (args[0] === 'halt' || args[0] === 'cancel') halt()
    if (args[0] === 'getconf') return ok(CONF)
    if (args[0] === 'segment') return ok(Number(args[1]) < 1 ? 'xin chào' : 'thế giới')
    return ok()
  })
  return { calls, state }
}

test('SAVA: bỏ đoạn ồn (kept=0), chốt theo giây VAD, hết lượt thì tự dừng + chèn', async ($, on) => {
  const clock = mock.clock(on)
  const { calls, state } = setup(on, [
    'READY 0.10 sava-q8.onnx\n',
    F(0.02, 3),
    'O 0.20\n',
    F(0.9, 10),
    'T 0.20 1.40 silence 1\n',
    'O 1.60\nT 1.60 1.80 silence 0\n', // tiếng gõ phím
    'O 2.00\n',
    F(0.9, 10),
    'T 2.00 3.10 turn 1\n',
    F(0.05, 30), // im ~2,4 s ⇒ tự dừng
  ])
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'flowvoice', args: 'refine off' } as any)
  await $.command.run({ command: 'flowvoice', args: '' } as any)
  await clock.advance(5000)

  const finals = calls.filter(c => c[0] === 'segment' && c[2] !== '')
  expect(finals.map(c => [c[1], c[2]])).toEqual([
    ['0.20', '1.20'],
    ['2.00', '1.10'],
  ])
  expect(calls.some(c => c[0] === 'halt')).toBe(true)
  expect(state.filled).toBe('xin chào thế giới')
})

test('SAVA không nghe thấy tiếng nói ⇒ không gọi STT', async ($, on) => {
  const clock = mock.clock(on)
  const { calls, state } = setup(on, ['READY 0.10 sava-q8.onnx\n', F(0.03, 20)])
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'flowvoice', args: 'refine off' } as any)
  await $.command.run({ command: 'flowvoice', args: '' } as any)
  await clock.settle()
  await $.command.run({ command: 'flowvoice', args: '' } as any)
  await clock.advance(3000)

  expect(calls.some(c => c[0] === 'segment' || c[0] === 'stop')).toBe(false)
  expect(state.filled).toBe('')
})

test('Tự dừng: hết lượt nhưng im chưa đủ STT_AUTO_STOP giây, nói tiếp ⇒ không dừng', async ($, on) => {
  const clock = mock.clock(on)
  const { calls } = setup(on, [
    'READY 0.10 sava-q8.onnx\n',
    'O 0.00\n',
    F(0.9, 10),
    'T 0.00 0.90 turn 1\n',
    F(0.05, 12), // im ~1 s (< 2 s)
    'O 1.80\n',
    F(0.9, 10),
  ])
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'flowvoice', args: 'refine off' } as any)
  await $.command.run({ command: 'flowvoice', args: '' } as any)
  await clock.advance(5000)

  expect(calls.some(c => c[0] === 'halt')).toBe(false)
})
