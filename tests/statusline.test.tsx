import { expect, mock, test } from 'claude-code/testing'

const BAR = {
  plugin: 'flowvoice',
  component: 'AbovePrompt',
  surface: 'terminal',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 100, scroll: { offset: 0, bodyRows: 10 }, view: {} },
} as const

function seed(on: any, values: Record<string, unknown>) {
  on("state.get", (_: unknown, e: any, next: any) => {
    const key = e?.key ?? e?.ref?.key
    return key in values ? { value: { value: key === 'levels' ? { shape: 'levels-1', value: values[key] } : values[key], version: 1 } } : next(e)
  })
}

test('idle: nút ● Ghi âm + tagline', async ($, on) => {
  seed(on, {})
  const ui = await $.ui.mount(BAR)
  expect((await ui.find({ type: 'Text', text: /Flow/ }))?.text).toContain('FlowVoice')
  expect((await ui.find({ type: 'Text', text: /● Ghi âm/ }))?.text).toContain('Ghi âm')
  expect(await ui.find({ type: 'Text', text: /stream|batch/ })).toBeUndefined()
  await ui.unmount()
})

test('recording: REC + waveform + nút Dừng + đang nói', async ($, on) => {
  const levels = Array.from({ length: 30 }, (_, i) => (i % 7) / 6)
  levels.push(0.9, 0.8, 0.95, 0.7)
  seed(on, { phase: 'recording', levels, ticks: 90 })
  const ui = await $.ui.mount(BAR)
  expect((await ui.find({ type: 'Text', text: /REC/ }))?.text).toMatch(/REC/)
  expect((await ui.find({ type: 'Text', text: /■ Dừng/ }))?.text).toContain('Dừng')
  const wave = await ui.find({ type: 'Text', text: /[▁▂▃▄▅▆▇█]/ })
  expect((await ui.find({ type: 'Text', text: /00:07 · đang nói/ }))?.text).toContain('đang nói')
  await ui.unmount()
})

test('transcribing: STT', async ($, on) => {
  seed(on, { phase: 'transcribing', levels: [0.5, 0.6], ticks: 2, frame: 3 })
  const ui = await $.ui.mount(BAR)
  expect((await ui.find({ type: 'Text', text: /STT/ }))?.text).toMatch(/STT/)
  await ui.unmount()
})

test('stream: hàng chữ trực tiếp — chốt sáng, tạm mờ', async ($, on) => {
  seed(on, { phase: 'recording', levels: [0.5], ticks: 3, committed: 'xin chào hôm nay', partial: 'tôi muốn' })
  const ui = await $.ui.mount(BAR)
  expect((await ui.find({ type: 'Text', text: /^xin chào hôm nay$/ }))?.text).toBe('xin chào hôm nay')
  expect((await ui.find({ type: 'Text', text: /tôi muốn/ }))?.text).toBe(' tôi muốn')
  await ui.unmount()
})

test('stream: chữ dài chỉ giữ phần cuối', async ($, on) => {
  seed(on, { phase: 'recording', levels: [0.5], ticks: 3, committed: 'a'.repeat(300), partial: 'đuôi' })
  const ui = await $.ui.mount(BAR)
  const all = (await ui.findAll({ type: 'Text' })).map(t => t.text).join('|')
  expect(all).toContain('|…a')
  expect(all).toContain('đuôi')
  await ui.unmount()
})

function stubProcess(on: any, runs: string[]) {
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_ROOT: '/m' } }))
  on('process.spawn', async function* () {
    runs.push('spawn')
    return { value: { code: 0, signal: null } }
  } as any)
  on('process.run', (_: unknown, e: any) => {
    runs.push(e.argv[2])
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
}

test('bấm chuột: nút ● Ghi âm bắt đầu ghi', async ($, on) => {
  mock.store(on)
  const runs: string[] = []
  stubProcess(on, runs)
  const ui = await $.ui.mount(BAR)
  expect((await ui.find({ type: 'Button' }))).toBeDefined()
  await ui.press({ key: 'rec' } as any)
  expect(runs).toContain('spawn')
  await ui.unmount()
})

test('bấm chuột lúc đang ghi: ✕ huỷ', async ($, on) => {
  mock.store(on)
  const clock = mock.clock(on)
  const runs: string[] = []
  let stop: () => void = () => {}
  const stopped = new Promise<void>(r => (stop = r))
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_ROOT: '/m' } }))
  on('process.spawn', async function* () {
    for (let i = 0; i < 5; i++) yield { stream: 'stdout', text: 'lavfi.astats.Overall.RMS_level=-50\n' }
    await stopped
    return { value: { code: 0, signal: null } }
  } as any)
  on('process.run', (_: unknown, e: any) => {
    runs.push(e.argv[2])
    if (e.argv[2] === 'cancel') stop()
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  const ui = await $.ui.mount(BAR)
  void ui.press({ key: 'rec' } as any)
  await clock.settle()
  expect((await ui.find({ type: 'Text', text: /REC/ }))?.text).toMatch(/REC/)
  await ui.press({ key: 'cancel' } as any)
  expect(runs).toContain('cancel')
  expect((await ui.find({ type: 'Text', text: /Ghi âm/ }))?.text).toContain('Ghi âm')
  await ui.unmount()
})

test('màn chờ: không logo, không nhãn FLOWVOICE, dòng 2 là tagline', async ($, on) => {
  seed(on, {})
  for (const surface of ['terminal', 'desktop']) {
    const ui = await $.ui.mount({ ...BAR, surface } as any)
    expect((await ui.findAll({ type: 'Text', text: /[▀▄█]/ })).length).toBe(0)
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /FLOWVOICE/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /Nói là chảy thành chữ/ })).toBeDefined()
    await ui.unmount()
  }
})

test('chờ và ghi âm đều 2 dòng: hàng 2 là tagline khi chưa có chữ (không giật)', async ($, on) => {
  const values: Record<string, unknown> = {}
  seed(on, values)
  for (const v of [{}, { phase: 'recording', ticks: 5 }, { phase: 'transcribing' }]) {
    for (const k of Object.keys(values)) delete values[k]
    Object.assign(values, v)
    const ui = await $.ui.mount(BAR)
    expect(await ui.find({ type: 'Text', text: /Nói là chảy thành chữ/ })).toBeDefined()
    await ui.unmount()
  }
})
