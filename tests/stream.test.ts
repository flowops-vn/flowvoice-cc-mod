import { expect, mock, test } from 'claude-code/testing'

const rms = (db: number) => `frame:0 pts:0\nlavfi.astats.Overall.RMS_level=${db}\n`

test('stream: cắt đoạn ở chỗ ngừng, ghép đúng thứ tự, chèn vào prompt', async ($, on) => {
  let halt: () => void = () => {}
  const halted = new Promise<void>(r => (halt = r))
  const calls: string[][] = []
  let filled = ''
  const clock = mock.clock(on)

  on('command.register', () => ({ value: { command: 'flowvoice' } }))
  mock.store(on)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_ROOT: '/mod' } }))
  on('prompt.read', () => ({ value: { text: '', cursor: 0 } }))
  on('prompt.fill', (_, e: any) => {
    filled = e.text
    return { isFilled: true }
  })
  on('process.spawn', async function* () {
    const pattern = [...Array(5).fill(-55), ...Array(15).fill(-25), ...Array(10).fill(-55), ...Array(15).fill(-25)]
    for (const db of pattern) yield { stream: 'stdout', text: rms(db) }
    await halted
    return { value: { code: 0, signal: null } }
  } as any)
  on('process.run', (_, e: any) => {
    const args: string[] = e.argv.slice(2)
    calls.push(args)
    if (args[0] === 'halt') halt()
    if (args[0] === 'segment') {
      const start = Number(args[1])
      return { value: { exitCode: 0, stdout: start < 1.5 ? 'xin chào' : 'thế giới', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'flowvoice', args: '' } as any)
  await clock.settle()
  await $.command.run({ command: 'flowvoice', args: '' } as any)
  await clock.advance(5000)

  const segs = calls.filter(c => c[0] === 'segment')
  // Đoạn 1 chốt có thời lượng; đoạn cuối chốt tới hết file, kèm ngữ cảnh đoạn trước.
  expect(segs.some(c => c[2] !== '')).toBe(true)
  expect(segs.at(-1)?.[3]).toBe('xin chào')
  expect(filled).toBe('xin chào thế giới')
})
