use std::collections::HashMap;
use std::io::Read;
use std::process::Command;

use crate::ffmpeg_check;
use crate::utils;

/// Keys that exiftool does not write (read-only or structural).
pub(crate) const EXIF_READONLY_KEYS: &[&str] = &["SourceFile", "FileName", "Directory"];

fn get_metadata_sync(path: String) -> Result<String, String> {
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
    Ok(s)
}

#[tauri::command]
pub async fn get_metadata(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || get_metadata_sync(path))
        .await
        .map_err(|e| e.to_string())?
}

fn get_metadata_exif_sync(path: String) -> Result<String, String> {
    if !ffmpeg_check::exiftool_available() {
        return Err(ffmpeg_check::EXIFTOOL_HINT.to_string());
    }
    let path = utils::path_for_cli(&path);
    let exiftool_bin = utils::resolve_bin("exiftool");
    let out = Command::new(&exiftool_bin)
        .args(["-j", "-n", path])
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .output()
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        return Err(format!("exiftool failed: {}", stderr.trim()));
    }
    let s = String::from_utf8(out.stdout).map_err(|e| e.to_string())?;
    Ok(s)
}

#[tauri::command]
pub async fn get_metadata_exif(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || get_metadata_exif_sync(path))
        .await
        .map_err(|e| e.to_string())?
}

fn write_metadata_sync(path: String, tags: HashMap<String, String>) -> Result<(), String> {
    if !ffmpeg_check::exiftool_available() {
        return Err(ffmpeg_check::EXIFTOOL_HINT.to_string());
    }
    let path = utils::path_for_cli(&path);
    let exiftool_bin = utils::resolve_bin("exiftool");
    let mut cmd = Command::new(&exiftool_bin);
    cmd.arg("-overwrite_original");
    for (k, v) in &tags {
        if EXIF_READONLY_KEYS.contains(&k.as_str()) {
            continue;
        }
        cmd.arg(format!("-{}={}", k, v));
    }
    cmd.arg(path);
    let out = cmd
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .output()
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        return Err(format!("exiftool failed: {}", stderr.trim()));
    }
    Ok(())
}

#[tauri::command]
pub async fn write_metadata(path: String, tags: HashMap<String, String>) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || write_metadata_sync(path, tags))
        .await
        .map_err(|e| e.to_string())?
}
