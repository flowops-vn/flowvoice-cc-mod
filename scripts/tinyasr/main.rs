//! TinyASR tiếng Việt (bản fine-tune) cho FlowVoice, chạy trên CPU: đọc âm thanh f32le 16 kHz mono từ stdin, in chữ.
//! vi.tzf và silero_vad.onnx nằm cạnh file chạy. Build bằng setup.sh.
use std::io::Read;

const SEC: usize = 16_000;

/// Bài dài: cắt ở chỗ êm nhất (0,2 s) trong khoảng 14–23 s.
fn pieces(pcm: &[f32]) -> Vec<&[f32]> {
    let (mut out, mut rest) = (Vec::new(), pcm);
    while rest.len() > 23 * SEC {
        let loud = |i: usize| rest[i..i + 3200].iter().map(|x| x * x).sum::<f32>();
        let cut = (14 * SEC..23 * SEC - 3200).step_by(800).min_by(|&a, &b| loud(a).total_cmp(&loud(b))).unwrap() + 1600;
        let (head, tail) = rest.split_at(cut);
        out.push(head);
        rest = tail;
    }
    out.push(rest);
    out
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let home = std::env::current_exe()?.canonicalize()?.parent().ok_or("không rõ thư mục cài")?.to_path_buf();
    let mut models = tinyasr::Models::load_file(home.join("vi.tzf"), home.join("silero_vad.onnx"))?;
    models.set_threads(4);
    let mut raw = Vec::new();
    std::io::stdin().lock().read_to_end(&mut raw)?;
    let pcm: Vec<f32> = raw.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect();
    let text: Vec<String> = pieces(&pcm).into_iter().map(|p| tinyasr::flowvoice_text(&models, p)).filter(|t| !t.is_empty()).collect();
    println!("{}", text.join(" "));
    Ok(())
}
