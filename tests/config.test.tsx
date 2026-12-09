import { expect, mock, test } from 'claude-code/testing'

const PANE = {
  plugin: 'flowvoice',
  component: 'Pane',
  requestId: 'voice-config',
  surface: 'terminal',
  props: { title: 'FlowVoice · Cấu hình', isFocused: true, bodyColumns: 90, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

function stub(on: any) {
  const calls: { argv: string[]; stdin?: string }[] = []
  const conf: Record<string, string> = {
    baseUrl: 'https://stt.flowops.vn/v1', model: 'cohere-transcribe-2.0-nano', language: 'vi', mic: ':0',
    maxSeconds: '300', refineModel: 'haiku', keyMask: 'sk-tr-…9d2c',
  }
  mock.store(on)
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_ROOT: '/m' } }))
  on('process.run', (_: unknown, e: any) => {
    const argv: string[] = e.argv.slice(2)
    calls.push({ argv, stdin: e.init?.stdin })
    let out = ''
    if (argv[0] === 'getconf') out = JSON.stringify(conf)
    if (argv[0] === 'models') out = '#time 0.3\ncohere-transcribe-2.0-nano\nwhisper-large-v3\n'
    if (argv[0] === 'mics') out = ':0\tMacBook Air Microphone\n:1\tAirPods\n'
    if (argv[0] === 'setconf') {
      const map: Record<string, string> = { STT_REFINE_MODEL: 'refineModel', STT_MODEL: 'model', STT_BASE_URL: 'baseUrl' }
      const field = map[argv[1] ?? ""]
      if (field) conf[field] = argv[2] ?? ""
      out = 'ok'
    }
    return { value: { exitCode: 0, stdout: out, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('command.register', () => ({ value: { command: 'flowvoice' } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  return calls
}

test('pane cấu hình: chọn giá trị, sửa ô chữ, lưu key qua stdin, báo URL sai', async ($, on) => {
  const clock = mock.clock(on)
  const calls = stub(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'flowvoice', args: 'config' } as any)
  await clock.settle()
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: /Kết nối STT được · 2 model/ })).toBeDefined()
  expect((await ui.find({ type: 'Text', text: /▸ API URL/ }))?.text).toContain('▸ API URL')
  expect(await ui.find({ type: 'Text', text: /↑↓ jk/ })).toBeDefined()

  // dòng lựa chọn: bấm = sang giá trị kế (Haiku → Sonnet), dòng chọn dời theo
  await ui.press({ key: 'row-refineModel' } as any)
  await clock.settle()
  expect(calls.some(c => c.argv.join(' ') === 'setconf STT_REFINE_MODEL sonnet')).toBe(true)
  expect((await ui.find({ type: 'Text', text: /▸ Model Claude/ }))?.text).toContain('Model Claude')

  // dòng khoá: bấm mở ô gõ, submit đi qua stdin, ô đóng lại
  await ui.press({ key: 'row-key' } as any)
  await clock.settle()
  expect(await ui.find({ type: 'Input' })).toBeDefined()
  await ui.input({ key: 'edit', text: 'sk-new-secret-123', kind: 'submit' })
  await clock.settle()
  const keyCall = calls.find(c => c.argv[1] === 'STT_API_KEY')
  expect(keyCall?.argv).toEqual(['setconf', 'STT_API_KEY', '-'])
  expect(keyCall?.stdin).toBe('sk-new-secret-123')
  expect(await ui.find({ type: 'Input' })).toBeUndefined()

  // URL sai ⇒ báo lỗi, không lưu
  await ui.press({ key: 'row-url' } as any)
  await clock.settle()
  await ui.input({ key: 'edit', text: 'không phải url', kind: 'submit' })
  await clock.settle()
  expect(await ui.find({ type: 'Text', text: /API URL phải bắt đầu/ })).toBeDefined()
  expect(calls.some(c => c.argv[1] === 'STT_BASE_URL')).toBe(false)

  // nút kiểm tra kết nối
  const before = calls.filter(c => c.argv[0] === 'models').length
  await ui.press({ key: 'row-test' } as any)
  await clock.settle()
  expect(calls.filter(c => c.argv[0] === 'models').length).toBe(before + 1)
  await ui.unmount()
})

test('pane cấu hình: chuột bấm dòng vẫn chạy', async ($, on) => {
  const clock = mock.clock(on)
  const calls = stub(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'flowvoice', args: 'config' } as any)
  await clock.settle()
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'row-lang' } as any)
  await clock.settle()
  expect(calls.some(c => c.argv.join(' ') === 'setconf STT_LANGUAGE en')).toBe(true)
  await ui.unmount()
})
