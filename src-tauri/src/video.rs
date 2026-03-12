use std::io::Read;
use std::process::Command;

use crate::utils;

#[derive(serde::Deserialize)]
struct FfprobeFormat {
    duration: Option<String>,
    format_name: Option<String>,
    bit_rate: Option<String>,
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
    pub format_name: Option<String>,
    pub bit_rate: Option<u64>,
}

pub(crate) fn parse_fps(r_frame_rate: &str) -> f64 {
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

pub(crate) fn get_video_info_sync(path: String) -> Result<VideoInfo, String> {
    let ffprobe_bin = utils::resolve_bin("ffprobe");
    let out = Command::new(&ffprobe_bin)
        .args([
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
        ])
        .arg(&path)
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null())
        .output()
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        return Err("ffprobe failed".to_string());
    }
    let mut s = String::new();
    std::io::Cursor::new(out.stdout)
        .read_to_string(&mut s)
        .map_err(|e| e.to_string())?;
    let data: FfprobeOutput = serde_json::from_str(&s).map_err(|e| e.to_string())?;
    let format = data.format.as_ref();
    let duration_sec = format
        .and_then(|f| f.duration.as_ref())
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
    let format_name = format.and_then(|f| f.format_name.clone());
    let bit_rate = format
        .and_then(|f| f.bit_rate.as_ref())
        .and_then(|b| b.parse::<u64>().ok());
    Ok(VideoInfo {
        duration_sec,
        fps,
        format_name,
        bit_rate,
    })
}

#[tauri::command]
pub async fn get_video_info(path: String) -> Result<VideoInfo, String> {
    tauri::async_runtime::spawn_blocking(move || get_video_info_sync(path))
        .await
        .map_err(|e| e.to_string())?
}

/// Map quality 0-100 to libx264 CRF (0-51, lower = better). 100 -> 18, 0 -> 51.
fn quality_to_h264_crf(quality: u8) -> u8 {
    let q = f64::from(quality);
    (51.0 - (q / 100.0) * 33.0).round().clamp(0.0, 51.0) as u8
}

/// Map quality 0-100 to VP9 CRF (0-63, lower = better). 100 -> 31, 0 -> 63.
fn quality_to_vp9_crf(quality: u8) -> u8 {
    let q = f64::from(quality);
    (63.0 - (q / 100.0) * 32.0).round().clamp(0.0, 63.0) as u8
}

fn convert_video_sync(
    input_path: String,
    output_path: String,
    fade_in_sec: f64,
    fade_out_sec: f64,
    output_format: Option<String>,
    quality: Option<u8>,
) -> Result<String, String> {
    let output_path = utils::unique_output_path(&output_path);

    let info = get_video_info_sync(input_path.clone())?;
    let duration_sec = info.duration_sec;
    let fps = info.fps;
    if duration_sec <= 0.0 {
        return Err("Could not get video duration".to_string());
    }
    let fade_in_frames = (fade_in_sec * fps).round().max(0.0) as u32;
    let total_frames = (duration_sec * fps).round().max(0.0) as u32;
    let fade_out_frames = (fade_out_sec * fps).round().max(0.0) as u32;
    let fade_out_start = total_frames.saturating_sub(fade_out_frames);

    let ffmpeg_bin = utils::resolve_bin("ffmpeg");
    let mut cmd = Command::new(&ffmpeg_bin);
    cmd.arg("-i").arg(&input_path);

    let vf = if fade_in_frames > 0 && fade_out_frames > 0 {
        format!(
            "fade=in:0:{fade_in_frames},fade=out:{fade_out_start}:{fade_out_frames}"
        )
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
        format!(
            "afade=t=in:st=0:d={fade_in_sec},afade=t=out:st={fade_out_st}:d={fade_out_sec}"
        )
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

    if let Some(ref fmt) = output_format {
        match fmt.as_str() {
            "webm" => {
                cmd.arg("-c:v").arg("libvpx-vp9").arg("-c:a").arg("libopus");
                if let Some(q) = quality {
                    cmd.arg("-crf").arg(quality_to_vp9_crf(q).to_string());
                }
                cmd.arg("-f").arg("webm");
            }
            "mkv" => {
                if let Some(q) = quality {
                    cmd.arg("-c:v").arg("libx264");
                    cmd.arg("-crf").arg(quality_to_h264_crf(q).to_string());
                }
                cmd.arg("-f").arg("matroska");
            }
            "mov" => {
                if let Some(q) = quality {
                    cmd.arg("-c:v").arg("libx264");
                    cmd.arg("-crf").arg(quality_to_h264_crf(q).to_string());
                }
                cmd.arg("-f").arg("mov");
            }
            _ => {}
        }
    }
    // mp4 or default: apply quality when no format set or format is mp4
    if output_format.as_deref().unwrap_or("mp4") == "mp4" {
        if let Some(q) = quality {
            cmd.arg("-c:v").arg("libx264");
            cmd.arg("-crf").arg(quality_to_h264_crf(q).to_string());
        }
    }

    cmd.arg("-map_metadata").arg("0");
    cmd.arg(&output_path);
    let status = cmd.status().map_err(|e| e.to_string())?;
    if status.success() {
        Ok(output_path)
    } else {
        Err("FFmpeg failed".to_string())
    }
}

#[tauri::command]
pub async fn convert_video(
    input_path: String,
    output_path: String,
    fade_in_sec: f64,
    fade_out_sec: f64,
    output_format: Option<String>,
    quality: Option<u8>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        convert_video_sync(
            input_path,
            output_path,
            fade_in_sec,
            fade_out_sec,
            output_format,
            quality,
        )
    })
    .await
    .map_err(|e| e.to_string())?
}
