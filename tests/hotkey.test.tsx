import { expect, mock, test } from 'claude-code/testing'

import { captureHotkey } from '../hooks/register'

// Phím tắt do mod tự bắt ở ô prompt (ui.key), đổi được qua STT_HOTKEY.
function stub(on: any, hotkey: string) {
  const runs: string[] = []
  const conf: Record<string, string> = { baseUrl: 'https://api.openai.com/v1', model: 'whisper-1', hotkey }
  mock.store(on)
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_ROOT: '/m' } }))
  on('process.spawn', async function* () {
    runs.push('spawn')
    return { value: { code: 0, signal: null } }
  } as any)
  on('process.run', (_: unknown, e: any) => {
    const argv: string[] = e.argv.slice(2)
    runs.push(argv.join(' '))
    if (argv[0] === 'setconf' && argv[1] === 'STT_HOTKEY') conf.hotkey = argv[2] ?? ''
    const out = argv[0] === 'getconf' ? JSON.stringify(conf) : ''
    return { value: { exitCode: 0, stdout: out, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('command.register', () => ({ value: { command: 'flowvoice' } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  return runs
}

test('ghi phím tắt: bấm tổ hợp → dạng chuẩn; phím hỏng/Option chưa Meta ⇒ báo lỗi', () => {
  expect(captureHotkey({ key: 'v', ctrl: true, meta: true }, false)).toEqual({ hotkey: 'ctrl+alt+v' })
  expect(captureHotkey({ key: 'V', meta: true }, false)).toEqual({ hotkey: 'alt+shift+v' })
  expect(captureHotkey({ key: 'ctrl+x v' }, false)).toEqual({ hotkey: 'ctrl+x v' })
  expect(captureHotkey({ key: 'x', ctrl: true }, false)).toEqual({ wait: true })
  expect(captureHotkey({ key: 'v' }, true)).toEqual({ hotkey: 'ctrl+x v' })
  expect('error' in captureHotkey({ key: 'c', ctrl: true }, false)).toBe(true)
  expect('error' in captureHotkey({ key: 'v' }, false)).toBe(true)
  expect(captureHotkey({ key: '√' }, false)).toMatchObject({ error: expect.stringContaining('Option as Meta') })
})

test('pane: ⏎ ở dòng Phím tắt ⇒ chờ bấm phím; ←→ vẫn đổi preset', async ($, on) => {
  const clock = mock.clock(on)
  const runs = stub(on, 'ctrl+x v')
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'flowvoice', args: 'config' } as any)
  await clock.settle()
  const ui = await $.ui.mount({
    plugin: 'flowvoice', component: 'Pane', requestId: 'voice-config', surface: 'terminal',
    props: { title: 'FlowVoice · Cấu hình', isFocused: true, bodyColumns: 90, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
  } as any)
  await ui.press({ key: 'row-hotkey' } as any)
  await clock.settle()
  expect(await ui.find({ type: 'Text', text: /đang chờ bấm phím/ })).toBeDefined()
  expect(runs.some(r => r.startsWith('setconf STT_HOTKEY'))).toBe(false)
  await ui.unmount()
})
