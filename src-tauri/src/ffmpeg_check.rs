use std::process::Command;

use crate::utils;

#[derive(serde::Serialize)]
pub struct FfmpegCheck {
    pub ffmpeg_available: bool,
    pub ffprobe_available: bool,
    pub ffmpeg_version: Option<String>,
    pub ffprobe_version: Option<String>,
    pub exiftool_available: bool,
}

pub(crate) const EXIFTOOL_HINT: &str =
    "exiftool is required for image conversion (EXIF preservation). Install with: brew install exiftool (macOS) or see https://exiftool.org";

pub(crate) fn exiftool_available() -> bool {
    let bin = utils::resolve_bin("exiftool");
    Command::new(&bin)
        .arg("-ver")
        .output()
        .ok()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

pub(crate) fn get_version(output: &[u8]) -> Option<String> {
    let s = std::str::from_utf8(output).ok()?;
    let first_line = s.lines().next()?;
    // "ffmpeg version 6.0 ..." or "ffprobe version 6.0 ..."
    let version = first_line
        .strip_prefix("ffmpeg version ")
        .or_else(|| first_line.strip_prefix("ffprobe version "))?;
    Some(version.split_whitespace().next()?.to_string())
}

#[tauri::command]
pub async fn check_ffmpeg() -> Result<FfmpegCheck, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let ffmpeg_bin = utils::resolve_bin("ffmpeg");
        let ffprobe_bin = utils::resolve_bin("ffprobe");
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

        Ok(FfmpegCheck {
            ffmpeg_available,
            ffprobe_available,
            ffmpeg_version,
            ffprobe_version,
            exiftool_available,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}
