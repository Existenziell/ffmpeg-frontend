use std::io::Write;
use std::process::{Command, Stdio};

use regex::Regex;
use crate::ffmpeg_check;
use crate::utils;

pub(crate) fn is_heif(path: &str) -> bool {
    let lower = path.to_lowercase();
    lower.ends_with(".heic") || lower.ends_with(".heif")
}

fn cleanup_heif(tmp: Option<&std::path::PathBuf>) {
    if let Some(ref t) = tmp {
        let _ = std::fs::remove_file(t);
    }
}

/// Post-process potrace SVG: remove DOCTYPE/metadata/preserveAspectRatio, round numbers.
fn simplify_svg(path: &std::path::Path) -> Result<(), String> {
    let content = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
    let lines: Vec<&str> = content.lines().collect();
    let start = lines
        .iter()
        .position(|l| l.contains("<svg"))
        .ok_or("SVG: no <svg> found")?;
    let mut out = lines[start..].join("\n");

    // Remove preserveAspectRatio attribute
    if let Some(i) = out.find(" preserveAspectRatio=\"") {
        let after = i + " preserveAspectRatio=\"".len();
        let end = out[after..].find('"').map(|j| after + j + 1).unwrap_or(after);
        out = format!("{}{}", &out[..i], &out[end..]);
    }

    // Remove <metadata>...</metadata>
    if let Some(start_meta) = out.find("<metadata>") {
        if let Some(end_meta) = out[start_meta..].find("</metadata>") {
            let end_meta = start_meta + end_meta + "</metadata>".len();
            out = format!("{}{}", &out[..start_meta], &out[end_meta..]);
        }
    }

    // Round numeric attributes to 2 decimal places (drop pt for width/height)
    let round_attr = |val: &str| -> String {
        val.split_whitespace()
            .map(|s| {
                let num = s.trim_end_matches("pt").parse::<f64>().unwrap_or(0.0);
                format!("{:.2}", num)
            })
            .collect::<Vec<_>>()
            .join(" ")
    };

    if let Some(cap) = Regex::new(r#"width="([^"]+)""#).unwrap().find(&out) {
        let full = cap.as_str();
        let val = &out[cap.start() + "width=\"".len()..cap.end() - 1];
        out = out.replacen(full, &format!("width=\"{}\"", round_attr(val)), 1);
    }
    if let Some(cap) = Regex::new(r#"height="([^"]+)""#).unwrap().find(&out) {
        let full = cap.as_str();
        let val = &out[cap.start() + "height=\"".len()..cap.end() - 1];
        out = out.replacen(full, &format!("height=\"{}\"", round_attr(val)), 1);
    }
    if let Some(cap) = Regex::new(r#"viewBox="([^"]+)""#).unwrap().find(&out) {
        let full = cap.as_str();
        let val = &out[cap.start() + "viewBox=\"".len()..cap.end() - 1];
        out = out.replacen(full, &format!("viewBox=\"{}\"", round_attr(val)), 1);
    }

    let transform_re = Regex::new(r#"transform="([^"]+)""#).unwrap();
    if let Some(cap) = transform_re.find(&out) {
        let val = &out[cap.start() + "transform=\"".len()..cap.end() - 1];
        let num_re = Regex::new(r"-?\d+\.?\d*").unwrap();
        let new_val = num_re.replace_all(val, |c: &regex::Captures<'_>| {
            let s = c.get(0).unwrap().as_str();
            s.parse::<f64>()
                .map(|n| format!("{:.2}", n))
                .unwrap_or_else(|_| s.to_string())
        });
        out = out.replacen(cap.as_str(), &format!("transform=\"{}\"", new_val), 1);
    }

    std::fs::File::create(path)
        .and_then(|mut f| f.write_all(out.as_bytes()))
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Decode a HEIF/HEIC file to a temporary PNG using macOS `sips`.
/// FFmpeg's HEIF demuxer can fail to reconstruct grid-tiled images (common in
/// iPhone photos), producing a single tile instead of the full picture. `sips`
/// uses Apple's native decoder which handles this correctly.
fn decode_heif_to_tmp(path: &str) -> Result<std::path::PathBuf, String> {
    let tmp = std::env::temp_dir().join(format!(
        "ffmpeg-frontend-heif-{}.png",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos()
    ));
    let out = Command::new("sips")
        .args(["-s", "format", "png", path, "--out"])
        .arg(&tmp)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .map_err(|e| format!("Failed to run sips: {e}"))?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        return Err(format!("sips failed to decode HEIF: {}", stderr.trim()));
    }
    Ok(tmp)
}

/// Build FFmpeg scale filter string from width/height. Uses -2 for auto to keep dimension divisible by 2.
pub(crate) fn build_scale_filter(width: Option<u32>, height: Option<u32>) -> Option<String> {
    match (width, height) {
        (Some(w), Some(h)) if w > 0 && h > 0 => Some(format!("{w}:{h}")),
        (Some(w), _) if w > 0 => Some(format!("{w}:-2")),
        (_, Some(h)) if h > 0 => Some(format!("-2:{h}")),
        _ => None,
    }
}

#[allow(clippy::too_many_arguments)]
fn convert_image_sync(
    input_path: String,
    output_path: String,
    format: String,
    quality: Option<u8>,
    width: Option<u32>,
    height: Option<u32>,
    #[allow(unused_variables)] anchor: Option<String>,
    #[allow(unused_variables)] trim: Option<bool>,
    #[allow(unused_variables)] margin: Option<f64>,
) -> Result<String, String> {
    let fmt = format.to_lowercase();
    if fmt.as_str() != "svg" && !ffmpeg_check::exiftool_available() {
        return Err(ffmpeg_check::EXIFTOOL_HINT.to_string());
    }

    let heif_tmp = if is_heif(&input_path) {
        Some(decode_heif_to_tmp(utils::path_for_cli(&input_path))?)
    } else {
        None
    };
    let effective_input = heif_tmp
        .as_ref()
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_else(|| utils::path_for_cli(&input_path).to_string());

    let output_path = utils::unique_output_path(&output_path);

    let orig_orientation = get_exif_orientation(utils::path_for_cli(&input_path));
    let orientation = if heif_tmp.is_some() {
        // sips may or may not bake EXIF orientation into the PNG pixels depending
        // on macOS version. Detect by comparing PNG dimensions with original: if
        // a 90° orientation was baked, width and height will be swapped.
        match orig_orientation {
            Some(orient) if (5..=8).contains(&orient) => {
                let orig = get_exif_dimensions(utils::path_for_cli(&input_path));
                let png = get_exif_dimensions(&effective_input);
                match (orig, png) {
                    (Some((ow, oh)), Some((pw, ph))) if pw == oh && ph == ow => None,
                    _ => Some(orient),
                }
            }
            Some(orient) if orient >= 2 => Some(orient),
            _ => None,
        }
    } else {
        orig_orientation
    };
    let vf_parts: Vec<String> = orientation
        .and_then(orientation_to_vf)
        .into_iter()
        .chain(
            build_scale_filter(width, height).map(|s| format!("scale={s}")),
        )
        .collect();
    let vf = if vf_parts.is_empty() {
        None
    } else {
        Some(vf_parts.join(","))
    };

    // SVG: raster → vector via potrace (FFmpeg cannot output SVG). No exiftool needed.
    if fmt.as_str() == "svg" {
        let potrace_bin = utils::resolve_bin("potrace");
        let mkbitmap_bin = utils::resolve_bin("mkbitmap");
        let pgm_tmp = std::env::temp_dir().join(format!(
            "ffmpeg-frontend-svg-{}.pgm",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        ));
        let vf_svg = vf
            .as_ref()
            .map(|s| format!("{},format=gray", s))
            .unwrap_or_else(|| "format=gray".to_string());
        let ffmpeg_bin = utils::resolve_bin("ffmpeg");
        let ff_out = Command::new(&ffmpeg_bin)
            .arg("-noautorotate")
            .arg("-i")
            .arg(&effective_input)
            .arg("-vf")
            .arg(&vf_svg)
            .arg("-frames:v")
            .arg("1")
            .arg("-y")
            .arg(&pgm_tmp)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .output()
            .map_err(|e| e.to_string());
        let out = match ff_out {
            Err(e) => {
                cleanup_heif(heif_tmp.as_ref());
                return Err(e);
            }
            Ok(o) => o,
        };
        if !out.status.success() {
            cleanup_heif(heif_tmp.as_ref());
            let _ = std::fs::remove_file(&pgm_tmp);
            let stderr = String::from_utf8_lossy(&out.stderr);
            return Err(format!(
                "FFmpeg (PGM) failed: {}",
                stderr.lines().last().unwrap_or("")
            ));
        }
        // mkbitmap -n temp.pgm -o - | potrace -s -o output.svg  (-n = nofilter for solid fill)
        let mkbitmap_out = Command::new(&mkbitmap_bin)
            .arg("-n")
            .arg(&pgm_tmp)
            .arg("-o")
            .arg("-")
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| {
                let _ = std::fs::remove_file(&pgm_tmp);
                format!("mkbitmap failed: {e}. Install potrace: brew install potrace")
            })?;
        let mut potrace_cmd = Command::new(&potrace_bin);
        potrace_cmd.arg("-s");
        if trim == Some(true) {
            potrace_cmd.arg("--tight");
            if let Some(m) = margin {
                if m > 0.0 {
                    potrace_cmd.arg("-M").arg(format!("{m}"));
                }
            }
        }
        let potrace_out = potrace_cmd
            .arg("-o")
            .arg(&output_path)
            .stdin(mkbitmap_out.stdout.unwrap())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .output()
            .map_err(|e| e.to_string());
        let _ = std::fs::remove_file(&pgm_tmp);
        if let Err(e) = potrace_out {
            cleanup_heif(heif_tmp.as_ref());
            return Err(e);
        }
        let potrace_out = potrace_out.unwrap();
        cleanup_heif(heif_tmp.as_ref());
        if !potrace_out.status.success() {
            let stderr = String::from_utf8_lossy(&potrace_out.stderr);
            return Err(format!("potrace failed: {}", stderr.trim()));
        }
        if let Err(e) = simplify_svg(std::path::Path::new(&output_path)) {
            cleanup_heif(heif_tmp.as_ref());
            return Err(format!("SVG post-process failed: {e}"));
        }
        return Ok(output_path);
    }

    let ffmpeg_bin = utils::resolve_bin("ffmpeg");
    let mut cmd = Command::new(&ffmpeg_bin);
    cmd.arg("-noautorotate");
    cmd.arg("-i").arg(&effective_input);

    if let Some(ref filter) = vf {
        cmd.arg("-vf").arg(filter);
    }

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
                let crf = 100 - q;
                cmd.arg("-crf").arg(crf.to_string());
            }
        }
        _ => {}
    }

    cmd.arg("-map_metadata").arg("0");
    cmd.arg(&output_path);
    let cleanup_tmp = || {
        if let Some(ref tmp) = heif_tmp {
            let _ = std::fs::remove_file(tmp);
        }
    };

    let output = cmd
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .map_err(|e| {
            cleanup_tmp();
            e.to_string()
        })?;
    if !output.status.success() {
        cleanup_tmp();
        let stderr = String::from_utf8_lossy(&output.stderr);
        let msg = stderr.trim();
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

    cleanup_tmp();

    let exiftool_bin = utils::resolve_bin("exiftool");
    let exif_out = Command::new(&exiftool_bin)
        .args([
            "-overwrite_original",
            "-TagsFromFile",
            utils::path_for_cli(&input_path),
            "--Orientation",
            &output_path,
        ])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .map_err(|e| e.to_string())?;
    if !exif_out.status.success() {
        let stderr = String::from_utf8_lossy(&exif_out.stderr);
        return Err(format!("EXIF copy failed: {}", stderr.trim()));
    }
    let orient_out = Command::new(&exiftool_bin)
        .args(["-overwrite_original", "-n", "-Orientation=1", &output_path])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .map_err(|e| e.to_string())?;
    if !orient_out.status.success() {
        let stderr = String::from_utf8_lossy(&orient_out.stderr);
        return Err(format!(
            "EXIF Orientation=1 failed: {}",
            stderr.trim()
        ));
    }

    // -TagsFromFile doesn't reliably copy ICC profiles (especially from HEIF).
    // Extract and embed explicitly so the output preserves the original color space.
    let icc_tmp = std::env::temp_dir().join(format!(
        "ffmpeg-frontend-icc-{}.icc",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos()
    ));
    let icc_extract = Command::new(&exiftool_bin)
        .args([
            "-b",
            "-ICC_Profile",
            utils::path_for_cli(&input_path),
        ])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output();
    if let Ok(ref out) = icc_extract {
        if out.status.success()
            && !out.stdout.is_empty()
            && std::fs::write(&icc_tmp, &out.stdout).is_ok()
        {
            let icc_arg = format!("-ICC_Profile<={}", icc_tmp.display());
            let _ = Command::new(&exiftool_bin)
                .args(["-overwrite_original", &icc_arg, &output_path])
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .output();
            let _ = std::fs::remove_file(&icc_tmp);
        }
    }

    Ok(output_path)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn convert_image(
    input_path: String,
    output_path: String,
    format: String,
    quality: Option<u8>,
    width: Option<u32>,
    height: Option<u32>,
    anchor: Option<String>,
    trim: Option<bool>,
    margin: Option<f64>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        convert_image_sync(
            input_path,
            output_path,
            format,
            quality,
            width,
            height,
            anchor,
            trim,
            margin,
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(serde::Deserialize)]
struct ImageFfprobeStream {
    width: u32,
    height: u32,
}

#[derive(serde::Deserialize)]
struct ImageFfprobeOutput {
    streams: Vec<ImageFfprobeStream>,
}

#[derive(serde::Serialize)]
pub struct ImageDimensions {
    width: u32,
    height: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    orientation: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    orientation_label: Option<String>,
}

/// EXIF Orientation 1–8 to human-readable label.
pub(crate) fn orientation_label(value: u8) -> &'static str {
    match value {
        1 => "Horizontal (normal)",
        2 => "Mirror horizontal",
        3 => "Rotate 180",
        4 => "Mirror vertical",
        5 => "Mirror horizontal + Rotate 270 CW",
        6 => "Rotate 90 CW",
        7 => "Mirror horizontal + Rotate 90 CW",
        8 => "Rotate 270 CW",
        _ => "Unknown",
    }
}

/// FFmpeg video filter string to normalize EXIF orientation to 1 (identity). Returns None for orientation 1 or invalid.
pub(crate) fn orientation_to_vf(orientation: u8) -> Option<String> {
    let f = match orientation {
        1 => return None,
        2 => "hflip",
        3 => "hflip,vflip",
        4 => "vflip",
        5 => "hflip,transpose=2",
        6 => "transpose=1",
        7 => "hflip,transpose=1",
        8 => "transpose=2",
        _ => return None,
    };
    Some(f.to_string())
}

/// exiftool JSON output for -ImageWidth -ImageHeight -j (array of one object).
#[derive(serde::Deserialize)]
struct ExifDimensionsEntry {
    #[serde(rename = "ImageWidth")]
    width: u32,
    #[serde(rename = "ImageHeight")]
    height: u32,
}

/// exiftool JSON output for -Orientation -j (array of one object).
#[derive(serde::Deserialize)]
struct ExifOrientationEntry {
    #[serde(rename = "Orientation")]
    orientation: Option<u8>,
}

/// Read pixel dimensions via exiftool. Works for HEIF, JPEG, PNG, etc.
fn get_exif_dimensions(path: &str) -> Option<(u32, u32)> {
    if !ffmpeg_check::exiftool_available() {
        return None;
    }
    let exiftool_bin = utils::resolve_bin("exiftool");
    let out = Command::new(&exiftool_bin)
        .args(["-s", "-n", "-ImageWidth", "-ImageHeight", "-j", path])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let json = String::from_utf8(out.stdout).ok()?;
    let entries: Vec<ExifDimensionsEntry> = serde_json::from_str(&json).ok()?;
    entries.into_iter().next().map(|e| (e.width, e.height))
}

/// Read EXIF Orientation (1–8) via exiftool. Returns None if exiftool unavailable, fails, or tag missing.
fn get_exif_orientation(path: &str) -> Option<u8> {
    if !ffmpeg_check::exiftool_available() {
        return None;
    }
    let exiftool_bin = utils::resolve_bin("exiftool");
    let out = Command::new(&exiftool_bin)
        .args(["-s", "-n", "-Orientation", "-j", path])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let json = String::from_utf8(out.stdout).ok()?;
    let entries: Vec<ExifOrientationEntry> = serde_json::from_str(&json).ok()?;
    entries.into_iter().next()?.orientation
}

/// Return display dimensions: swap width/height when EXIF Orientation is 5, 6, 7, or 8 (90° rotation).
fn apply_orientation(width: u32, height: u32, path: &str) -> (u32, u32) {
    let swap =
        get_exif_orientation(path).is_some_and(|o| (5..=8).contains(&o));
    if swap {
        (height, width)
    } else {
        (width, height)
    }
}

pub(crate) fn get_image_dimensions_sync(path: String) -> Result<ImageDimensions, String> {
    let path_str = utils::path_for_cli(&path);
    let path_lower = path_str.to_lowercase();

    // HEIF/HEIC often report thumbnail or half-size streams to ffprobe; use exiftool and pick largest entry for full-resolution dimensions.
    if (path_lower.ends_with(".heif") || path_lower.ends_with(".heic"))
        && ffmpeg_check::exiftool_available()
    {
        let exiftool_bin = utils::resolve_bin("exiftool");
        let out = Command::new(&exiftool_bin)
            .args(["-s", "-n", "-ImageWidth", "-ImageHeight", "-j", path_str])
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .output()
            .map_err(|e| e.to_string())?;
        if out.status.success() {
            let json = String::from_utf8(out.stdout).map_err(|e| e.to_string())?;
            let entries: Vec<ExifDimensionsEntry> =
                serde_json::from_str(&json).map_err(|e| e.to_string())?;
            // HEIF/HEIC can have multiple images (primary + preview/thumbnail); pick largest so we get full-resolution dimensions.
            if let Some(e) = entries
                .into_iter()
                .max_by_key(|e| e.width as u64 * e.height as u64)
            {
                let (width, height) = apply_orientation(e.width, e.height, path_str);
                let ori = get_exif_orientation(path_str);
                return Ok(ImageDimensions {
                    width,
                    height,
                    orientation: ori,
                    orientation_label: ori.map(|o| orientation_label(o).to_string()),
                });
            }
        }
        // Fall through to ffprobe if exiftool fails or returns no entry
    }

    let ffprobe_bin = utils::resolve_bin("ffprobe");
    let out = Command::new(&ffprobe_bin)
        .args([
            "-v",
            "error",
            "-select_streams",
            "v",
            "-show_entries",
            "stream=width,height",
            "-of",
            "json",
        ])
        .arg(path_str)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        return Err(format!("ffprobe failed: {}", stderr.trim()));
    }
    let json = String::from_utf8(out.stdout).map_err(|e| e.to_string())?;
    let parsed: ImageFfprobeOutput = serde_json::from_str(&json).map_err(|e| e.to_string())?;
    let s = parsed
        .streams
        .into_iter()
        .max_by_key(|stream| stream.width * stream.height)
        .ok_or("No stream found")?;
    let (width, height) = apply_orientation(s.width, s.height, path_str);
    let ori = get_exif_orientation(path_str);
    Ok(ImageDimensions {
        width,
        height,
        orientation: ori,
        orientation_label: ori.map(|o| orientation_label(o).to_string()),
    })
}

#[tauri::command]
pub async fn get_image_dimensions(path: String) -> Result<ImageDimensions, String> {
    tauri::async_runtime::spawn_blocking(move || get_image_dimensions_sync(path))
        .await
        .map_err(|e| e.to_string())?
}

