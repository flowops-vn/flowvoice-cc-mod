export type VoiceConfig = {
  /** api: dịch vụ tương thích OpenAI | local: TinyASR tiếng Việt chạy tại máy */
  engine: string
  /** '1' ⇒ đã cài TinyASR tại máy */
  localReady: string
  baseUrl: string
  model: string
  language: string
  mic: string
  maxSeconds: string
  refineModel: string
  keyMask: string
  /** sava | off */
  vad: string
  /** q8 | q4 | fp32 */
  vadModel: string
  /** Giây im lặng (sau tiếng nói cuối) thì tự dừng + chèn; '0' = tắt */
  autoStop: string
  /** Phím tắt bật/tắt ghi, dạng chuẩn (`ctrl+x v`, `ctrl+alt+v`); rỗng = tắt. */
  hotkey: string
  /** '1' ⇒ đã cài onnxruntime-node + model */
  vadReady: string
}

export type VoiceMic = { id: string; name: string }

export type VoicePhase = 'idle' | 'recording' | 'transcribing' | 'refining' | 'done' | 'error'

declare module 'claude-code' {
  interface PluginState {
    'flowvoice': {
      phase: VoicePhase
      /** Mức âm 0..1 gần nhất, mới nhất ở cuối. */
      levels: Shaped<number[]>
      /** Số mẫu mức âm đã nhận trong lần ghi này (mỗi mẫu 80 ms). */
      ticks: number
      /** Khung hoạt ảnh khi đang nhận dạng. */
      frame: number
      /** Chữ ngắn cho trạng thái done/error. */
      note: string
      /** Chữ các đoạn đã chốt (stream). */
      committed: string
      /** Chữ tạm của đoạn đang nói (stream). */
      partial: string
      /** stream: chữ hiện dần; batch: nói xong mới nhận dạng. */
      mode: 'stream' | 'batch'
      /** Sửa bản chép lời bằng model của session (haiku) theo ngữ cảnh. */
      refine: boolean
      cfg: Shaped<VoiceConfig>
      cfgModels: Shaped<string[]>
      cfgMics: Shaped<VoiceMic[]>
      cfgNote: string
      /** Dòng đang chọn trong pane cấu hình (đọc để redraw). */
      cfgRow: number
      /** Dòng đang gõ (rỗng = không). */
      cfgEdit: string
      /** Xác suất tiếng nói theo SAVA; -1 = không có VAD. */
      speech: number
    }
  }
}
