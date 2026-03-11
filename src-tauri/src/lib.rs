// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
use std::collections::HashMap;
use std::process::{Command, Stdio};
use std::io::Read;

#[derive(serde::Serialize)]
pub struct FfmpegCheck {
    pub ffmpeg_available: bool,
    pub ffprobe_available: bool,
    pub ffmpeg_version: Option<String>,
    pub ffprobe_version: Option<String>,
    pub exiftool_available: bool,
}

/// Resolve path to an executable, checking PATH then common macOS Homebrew locations.
fn resolve_bin(name: &str) -> std::path::PathBuf {
    if which(name).is_some() {
        return std::path::PathBuf::from(name);
    }
    #[cfg(target_os = "macos")]
    for prefix in ["/opt/homebrew/bin", "/usr/local/bin"] {
        let path = std::path::PathBuf::from(prefix).join(name);
        if path.exists() {
            return path;
        }
    }
    std::path::PathBuf::from(name)
}

/// Find executable in PATH (simple check using Command).
fn which(name: &str) -> Option<()> {
    let out = Command::new(name).arg("-version").output().ok()?;
    out.status.success().then_some(())
}

fn exiftool_available() -> bool {
    let bin = resolve_bin("exiftool");
    Command::new(&bin).arg("-ver").output().ok().map(|o| o.status.success()).unwrap_or(false)
}

fn get_version(output: &[u8]) -> Option<String> {
    let s = std::str::from_utf8(output).ok()?;
    let first_line = s.lines().next()?;
    // "ffmpeg version 6.0 ..." or "ffprobe version 6.0 ..."
    let version = first_line
        .strip_prefix("ffmpeg version ")
        .or_else(|| first_line.strip_prefix("ffprobe version "))?;
    Some(version.split_whitespace().next()?.to_string())
}

#[tauri::command]
fn check_ffmpeg() -> FfmpegCheck {
    let ffmpeg_bin = resolve_bin("ffmpeg");
    let ffprobe_bin = resolve_bin("ffprobe");
    let ffmpeg_out = Command::new(&ffmpeg_bin).arg("-version").output();
    let ffprobe_out = Command::new(&ffprobe_bin).arg("-version").output();

    let (ffmpeg_available, ffmpeg_version) = match &ffmpeg_out {
        Ok(o) if o.status.success() => (true, get_version(&o.stdout)),
        _ => (false, None),
    };
    let (ffprobe_available, ffprobe_version) = match &ffprobe_out {
        Ok(o) if o.status.success() => (true, get_version(&o.stdout)),
        _ => (false, None),
    };

    let exiftool_available = exiftool_available();

    FfmpegCheck {
        ffmpeg_available,
        ffprobe_available,
        ffmpeg_version,
        ffprobe_version,
        exiftool_available,
    }
}

const EXIFTOOL_HINT: &str = "exiftool is required for image conversion (EXIF preservation). Install with: brew install exiftool (macOS) or see https://exiftool.org";

#[tauri::command]
fn convert_image(
    input_path: String,
    output_path: String,
    format: String,
    quality: Option<u8>,
    scale: Option<String>,
) -> Result<(), String> {
    if !exiftool_available() {
        return Err(EXIFTOOL_HINT.to_string());
    }

    let ffmpeg_bin = resolve_bin("ffmpeg");
    let mut cmd = Command::new(&ffmpeg_bin);
    cmd.arg("-y").arg("-i").arg(&input_path);

    if let Some(scale_str) = &scale {
        if !scale_str.is_empty() {
            cmd.arg("-vf").arg(format!("scale={scale_str}"));
        }
    }

    let fmt = format.to_lowercase();
    match fmt.as_str() {
        "webp" => {
            cmd.arg("-c:v").arg("libwebp");
            if let Some(q) = quality {
                cmd.arg("-quality").arg(q.to_string());
            }
        }
        "jpg" | "jpeg" => {
            if let Some(q) = quality {
                // FFmpeg JPEG quality: 2-31 (lower = better), map 0-100 -> 31-2
                let qv = (31.0 - (f64::from(q) / 100.0) * 29.0).round() as u8;
                cmd.arg("-q:v").arg(qv.to_string());
            }
        }
        "avif" => {
            if let Some(q) = quality {
                let crf = (100 - q) as u8; // 0-100 quality -> crf 100-0
                cmd.arg("-crf").arg(crf.to_string());
            }
        }
        "tiff" => {
            cmd.arg("-c:v").arg("tiff");
        }
        "bmp" => {
            cmd.arg("-c:v").arg("bmp");
        }
        _ => {}
    }

    cmd.arg("-map_metadata").arg("0");
    cmd.arg(&output_path);
    let output = cmd
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .map_err(|e| e.to_string())?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let msg = stderr.trim();
        // Keep only error-relevant lines (skip version banner and config)
        let short: String = msg
            .lines()
            .filter(|l| {
                let lower = l.to_lowercase();
                lower.contains("error")
                    || lower.contains("unknown encoder")
                    || lower.contains("encoder not found")
                    || lower.contains("invalid")
                    || lower.starts_with('[')
            })
            .collect::<Vec<_>>()
            .join(" ");
        let display_msg: String = if short.is_empty() {
            msg.to_string()
        } else {
            short
        };
        let hint = if (msg.contains("Unknown encoder") || msg.contains("Encoder not found"))
            && fmt.as_str() == "webp"
        {
            " To get WebP support on macOS: brew tap homebrew-ffmpeg/ffmpeg && brew install homebrew-ffmpeg/ffmpeg/ffmpeg"
        } else {
            ""
        };
        return Err(if display_msg.is_empty() {
            format!("FFmpeg failed.{hint}")
        } else {
            format!("FFmpeg failed: {display_msg}.{hint}")
        });
    }

    let exiftool_bin = resolve_bin("exiftool");
    let exif_out = Command::new(&exiftool_bin)
        .args(["-overwrite_original", "-TagsFromFile", &input_path, &output_path])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .map_err(|e| e.to_string())?;
    if !exif_out.status.success() {
        let stderr = String::from_utf8_lossy(&exif_out.stderr);
        return Err(format!("EXIF copy failed: {}", stderr.trim()));
    }
    Ok(())
}

#[derive(serde::Deserialize)]
struct FfprobeFormat {
    duration: Option<String>,
}

#[derive(serde::Deserialize)]
struct FfprobeStream {
    codec_type: Option<String>,
    r_frame_rate: Option<String>,
}

#[derive(serde::Deserialize)]
struct FfprobeOutput {
    format: Option<FfprobeFormat>,
    streams: Option<Vec<FfprobeStream>>,
}

#[derive(serde::Serialize)]
pub struct VideoInfo {
    pub duration_sec: f64,
    pub fps: f64,
}

fn parse_fps(r_frame_rate: &str) -> f64 {
    let parts: Vec<&str> = r_frame_rate.split('/').collect();
    if parts.len() == 2 {
        if let (Ok(a), Ok(b)) = (parts[0].trim().parse::<f64>(), parts[1].trim().parse::<f64>()) {
            if b > 0.0 {
                return a / b;
            }
        }
    }
    30.0
}

#[tauri::command]
fn get_video_info(path: String) -> Result<VideoInfo, String> {
    let ffprobe_bin = resolve_bin("ffprobe");
    let out = Command::new(&ffprobe_bin)
        .args(["-v", "quiet", "-print_format", "json", "-show_format", "-show_streams"])
        .arg(&path)
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .output()
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        return Err("ffprobe failed".to_string());
    }
    let mut s = String::new();
    std::io::Cursor::new(out.stdout).read_to_string(&mut s).map_err(|e| e.to_string())?;
    let data: FfprobeOutput = serde_json::from_str(&s).map_err(|e| e.to_string())?;
    let duration_sec = data
        .format
        .and_then(|f| f.duration)
        .and_then(|d| d.parse::<f64>().ok())
        .unwrap_or(0.0);
    let fps = data
        .streams
        .unwrap_or_default()
        .into_iter()
        .find(|s| s.codec_type.as_deref() == Some("video"))
        .and_then(|s| s.r_frame_rate)
        .map(|r| parse_fps(&r))
        .unwrap_or(30.0);
    Ok(VideoInfo { duration_sec, fps })
}

#[tauri::command]
fn convert_video(
    input_path: String,
    output_path: String,
    fade_in_sec: f64,
    fade_out_sec: f64,
    _output_format: Option<String>,
) -> Result<(), String> {
    let info = get_video_info(input_path.clone())?;
    let duration_sec = info.duration_sec;
    let fps = info.fps;
    if duration_sec <= 0.0 {
        return Err("Could not get video duration".to_string());
    }
    let fade_in_frames = (fade_in_sec * fps).round().max(0.0) as u32;
    let total_frames = (duration_sec * fps).round().max(0.0) as u32;
    let fade_out_frames = (fade_out_sec * fps).round().max(0.0) as u32;
    let fade_out_start = total_frames.saturating_sub(fade_out_frames);

    let ffmpeg_bin = resolve_bin("ffmpeg");
    let mut cmd = Command::new(&ffmpeg_bin);
    cmd.arg("-y").arg("-i").arg(&input_path);

    let vf = if fade_in_frames > 0 && fade_out_frames > 0 {
        format!("fade=in:0:{fade_in_frames},fade=out:{fade_out_start}:{fade_out_frames}")
    } else if fade_in_frames > 0 {
        format!("fade=in:0:{fade_in_frames}")
    } else if fade_out_frames > 0 {
        format!("fade=out:{fade_out_start}:{fade_out_frames}")
    } else {
        String::new()
    };

    if !vf.is_empty() {
        cmd.arg("-vf").arg(&vf);
    }

    let fade_out_st = duration_sec - fade_out_sec;
    let af = if fade_in_sec > 0.0 && fade_out_sec > 0.0 {
        format!("afade=t=in:st=0:d={fade_in_sec},afade=t=out:st={fade_out_st}:d={fade_out_sec}")
    } else if fade_in_sec > 0.0 {
        format!("afade=t=in:st=0:d={fade_in_sec}")
    } else if fade_out_sec > 0.0 {
        format!("afade=t=out:st={fade_out_st}:d={fade_out_sec}")
    } else {
        String::new()
    };

    if !af.is_empty() {
        cmd.arg("-af").arg(&af);
    }

    cmd.arg("-map_metadata").arg("0");
    cmd.arg(&output_path);
    let status = cmd.status().map_err(|e| e.to_string())?;
    if status.success() {
        Ok(())
    } else {
        Err("FFmpeg failed".to_string())
    }
}

#[tauri::command]
fn get_metadata(path: String) -> Result<String, String> {
    let ffprobe_bin = resolve_bin("ffprobe");
    let out = Command::new(&ffprobe_bin)
        .args(["-v", "quiet", "-print_format", "json", "-show_format", "-show_streams"])
        .arg(&path)
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .output()
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        return Err("ffprobe failed".to_string());
    }
    let mut s = String::new();
    std::io::Cursor::new(out.stdout).read_to_string(&mut s).map_err(|e| e.to_string())?;
    Ok(s)
}

#[tauri::command]
fn get_metadata_exif(path: String) -> Result<String, String> {
    if !exiftool_available() {
        return Err(EXIFTOOL_HINT.to_string());
    }
    let exiftool_bin = resolve_bin("exiftool");
    let out = Command::new(&exiftool_bin)
        .args(["-j", &path])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        return Err(format!("exiftool failed: {}", stderr.trim()));
    }
    let s = String::from_utf8(out.stdout).map_err(|e| e.to_string())?;
    Ok(s)
}

/// Keys that exiftool does not write (read-only or structural).
const EXIF_READONLY_KEYS: &[&str] = &["SourceFile", "FileName", "Directory"];

#[tauri::command]
fn write_metadata(path: String, tags: HashMap<String, String>) -> Result<(), String> {
    if !exiftool_available() {
        return Err(EXIFTOOL_HINT.to_string());
    }
    let exiftool_bin = resolve_bin("exiftool");
    let mut cmd = Command::new(&exiftool_bin);
    cmd.arg("-overwrite_original");
    for (k, v) in &tags {
        if EXIF_READONLY_KEYS.contains(&k.as_str()) {
            continue;
        }
        cmd.arg(format!("{}={}", k, v));
    }
    cmd.arg(&path);
    let out = cmd
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        return Err(format!("exiftool failed: {}", stderr.trim()));
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            check_ffmpeg,
            convert_image,
            get_video_info,
            convert_video,
            get_metadata,
            get_metadata_exif,
            write_metadata,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
