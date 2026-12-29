
// ── FlowVoice: setup.sh nối đoạn này vào cuối lib.rs của tinyasr trước khi build (encoder và bộ giải mã là hàm nội bộ) ──
/// Chữ của cả đoạn âm thanh 16 kHz mono (tối đa ~24 s), ngữ cảnh đầy đủ, beam 4.
#[cfg(feature = "std")]
pub fn flowvoice_text(m: &Models, pcm: &[f32]) -> String {
    let frames = fbank::Fbank::num_frames(pcm.len());
    if frames < 20 { return String::new() }
    m.with_threads(|| {
        let feats = fbank::Fbank::new().frames(pcm, 0, frames);
        let (enc, te) = m.asr.encode_full(&feats, frames, 0);
        let tokens = m.asr.search(&enc, te, 0, DEFAULT_BEAM, false, None);
        text::words(&m.asr.pieces, &tokens, 0.0).into_iter().map(|w| w.w).collect::<Vec<_>>().join(" ")
    })
}
