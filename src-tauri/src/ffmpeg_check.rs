use crate::utils;

#[derive(serde::Serialize)]
pub struct FfmpegCheck {
    pub ffmpeg_available: bool,
    pub ffprobe_available: bool,
    pub ffmpeg_version: Option<String>,
    pub ffprobe_version: Option<String>,
    pub exiftool_available: bool,
    pub ffmpeg_path: Option<String>,
    pub ffprobe_path: Option<String>,
    pub exiftool_path: Option<String>,
    pub ffmpeg_error: Option<String>,
    pub ffprobe_error: Option<String>,
    pub exiftool_error: Option<String>,
}

pub(crate) const EXIFTOOL_HINT: &str =
    "exiftool is required for image conversion (EXIF preservation). Install with: brew install exiftool (macOS) or see https://exiftool.org";

pub(crate) fn exiftool_available() -> bool {
    utils::tool_command("exiftool")
        .arg("-ver")
        .output()
        .ok()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

fn cmd_error(e: &std::io::Error) -> String {
    // Include the OS error details, which often contains helpful hints on macOS
    // (e.g. "No such file", "Permission denied", "Bad CPU type in executable").
    e.to_string()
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
        let exiftool_bin = utils::resolve_bin("exiftool");

        let ffmpeg_out = utils::tool_command("ffmpeg").arg("-version").output();
        let ffprobe_out = utils::tool_command("ffprobe").arg("-version").output();
        let exiftool_out = utils::tool_command("exiftool").arg("-ver").output();

        let (ffmpeg_available, ffmpeg_version, ffmpeg_error) = match &ffmpeg_out {
            Ok(o) if o.status.success() => (true, get_version(&o.stdout), None),
            Ok(o) => (
                false,
                None,
                Some(format!(
                    "Exited with status {}",
                    o.status.code().unwrap_or(-1)
                )),
            ),
            Err(e) => (false, None, Some(cmd_error(e))),
        };
        let (ffprobe_available, ffprobe_version, ffprobe_error) = match &ffprobe_out {
            Ok(o) if o.status.success() => (true, get_version(&o.stdout), None),
            Ok(o) => (
                false,
                None,
                Some(format!(
                    "Exited with status {}",
                    o.status.code().unwrap_or(-1)
                )),
            ),
            Err(e) => (false, None, Some(cmd_error(e))),
        };

        let (exiftool_available, exiftool_error) = match &exiftool_out {
            Ok(o) if o.status.success() => (true, None),
            Ok(o) => (
                false,
                Some(format!(
                    "Exited with status {}",
                    o.status.code().unwrap_or(-1)
                )),
            ),
            Err(e) => (false, Some(cmd_error(e))),
        };

        Ok(FfmpegCheck {
            ffmpeg_available,
            ffprobe_available,
            ffmpeg_version,
            ffprobe_version,
            exiftool_available,
            ffmpeg_path: Some(ffmpeg_bin.to_string_lossy().into_owned()),
            ffprobe_path: Some(ffprobe_bin.to_string_lossy().into_owned()),
            exiftool_path: Some(exiftool_bin.to_string_lossy().into_owned()),
            ffmpeg_error,
            ffprobe_error,
            exiftool_error,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}
