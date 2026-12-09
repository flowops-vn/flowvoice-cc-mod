import { expect, mock, test } from 'claude-code/testing'

function setup(on: any, reply: string) {
  let halt: () => void = () => {}
  const halted = new Promise<void>(r => (halt = r))
  const seen: { filled: string; prompt: string } = { filled: '', prompt: '' }
  mock.store(on)
  on('command.register', () => ({ value: { command: 'flowvoice' } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('session.messages', () => ({ value: [{ role: 'user', text: 'sửa file register.tsx trong voice-stt', toolUses: [] }] }))
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_ROOT: '/mod' } }))
  on('prompt.read', () => ({ value: { text: '', cursor: 0 } }))
  on('prompt.fill', (_: unknown, e: any) => {
    seen.filled = e.text
    return { isFilled: true }
  })
  on('model.complete', (_: unknown, e: any) => {
    seen.prompt = String(e.prompt)
    return { value: { isAnswered: true, text: reply, usage: { input_tokens: 1, output_tokens: 1 }, model: 'haiku' } }
  })
  on('process.spawn', async function* () {
    for (let i = 0; i < 20; i++) yield { stream: 'stdout', text: 'lavfi.astats.Overall.RMS_level=-20\n' }
    await halted
    return { value: { code: 0, signal: null } }
  } as any)
  on('process.run', (_: unknown, e: any) => {
    const a = e.argv[2]
    if (a === 'halt') halt()
    const out = a === 'segment' ? 'sửa phai ri dít tơ chấm ti ét ích' : a === 'context' ? 'Dự án: voice-stt' : ''
    return { value: { exitCode: 0, stdout: out, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  return seen
}

async function speak($: any, clock: any) {
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'flowvoice', args: '' } as any)
  await clock.settle()
  await $.command.run({ command: 'flowvoice', args: '' } as any)
}

test('refine: chèn bản haiku đã sửa, prompt mang ngữ cảnh', async ($, on) => {
  const clock = mock.clock(on)
  const seen = setup(on, 'Sửa file register.tsx')
  await speak($, clock)
  await clock.advance(5000)
  expect(seen.filled).toBe('Sửa file register.tsx')
  expect(seen.prompt).toContain('register.tsx trong voice-stt')
  expect(seen.prompt).toContain('Dự án: voice-stt')
})

test('refine: model lạc đề (trả lời dài) ⇒ giữ bản gốc', async ($, on) => {
  const clock = mock.clock(on)
  const seen = setup(on, 'Chắc chắn rồi! '.repeat(30))
  await speak($, clock)
  await clock.advance(5000)
  expect(seen.filled).toBe('sửa phai ri dít tơ chấm ti ét ích')
})

test('refine tắt ⇒ chèn nguyên văn', async ($, on) => {
  const clock = mock.clock(on)
  const seen = setup(on, 'Sửa file register.tsx')
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'flowvoice', args: 'refine off' } as any)
  await $.command.run({ command: 'flowvoice', args: '' } as any)
  await clock.settle()
  await $.command.run({ command: 'flowvoice', args: '' } as any)
  await clock.advance(5000)
  expect(seen.filled).toBe('sửa phai ri dít tơ chấm ti ét ích')
})
