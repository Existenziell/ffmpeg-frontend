use super::*;

// --- get_version ---

#[test]
fn get_version_parses_ffmpeg() {
    let input = b"ffmpeg version 6.1.2 Copyright (c) 2000-2024 the FFmpeg developers";
    assert_eq!(get_version(input), Some("6.1.2".to_string()));
}

#[test]
fn get_version_parses_ffprobe() {
    let input = b"ffprobe version 7.0 Copyright (c) blah";
    assert_eq!(get_version(input), Some("7.0".to_string()));
}

#[test]
fn get_version_multiline() {
    let input = b"ffmpeg version 8.0 Copyright\nbuilt with Apple clang\nconfiguration: --enable-gpl";
    assert_eq!(get_version(input), Some("8.0".to_string()));
}

#[test]
fn get_version_returns_none_for_unrecognised() {
    assert_eq!(get_version(b"not a version string"), None);
}

#[test]
fn get_version_returns_none_for_empty() {
    assert_eq!(get_version(b""), None);
}

// --- resolve_bin (macOS) ---

#[cfg(target_os = "macos")]
fn write_fake_tool(dir: &std::path::Path, name: &str) -> std::path::PathBuf {
    let path = dir.join(name);
    // Some macOS setups mount the temp directory with `noexec`, which makes
    // shell scripts fail to execute. Prefer a symlink to an existing executable.
    #[cfg(unix)]
    {
        use std::os::unix::fs as unix_fs;
        if unix_fs::symlink("/usr/bin/true", &path).is_ok() {
            return path;
        }
    }

    std::fs::write(
        &path,
        "#!/bin/sh\nif [ \"$1\" = \"-version\" ] || [ \"$1\" = \"-ver\" ]; then\n  exit 0\nfi\nexit 1\n",
    )
    .unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mut perms = std::fs::metadata(&path).unwrap().permissions();
        perms.set_mode(0o755);
        std::fs::set_permissions(&path, perms).unwrap();
    }
    path
}

#[test]
#[cfg(target_os = "macos")]
fn resolve_bin_prefers_path_when_available() {
    let dir = std::env::temp_dir().join(format!(
        "ffmpeg-frontend-test-resolve-path-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos()
    ));
    let _ = std::fs::create_dir_all(&dir);
    write_fake_tool(&dir, "ffmpeg");

    let old_path = std::env::var("PATH").unwrap_or_default();
    let new_path = format!("{}:{}", dir.to_string_lossy(), old_path);
    std::env::set_var("PATH", new_path);

    let resolved = crate::utils::resolve_bin("ffmpeg");
    assert_eq!(resolved, std::path::PathBuf::from("ffmpeg"));

    let _ = std::fs::remove_dir_all(&dir);
    std::env::set_var("PATH", old_path);
}

#[test]
#[cfg(target_os = "macos")]
fn resolve_bin_finds_asdf_shim_without_path() {
    let home = std::env::temp_dir().join(format!(
        "ffmpeg-frontend-test-home-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos()
    ));
    let shims = home.join(".asdf/shims");
    let _ = std::fs::create_dir_all(&shims);
    let tool_name = "ffmpeg-frontend-test-tool";
    let fake = write_fake_tool(&shims, tool_name);

    let old_path = std::env::var("PATH").unwrap_or_default();
    let old_home = std::env::var("HOME").unwrap_or_default();
    std::env::set_var("PATH", "/usr/bin:/bin");
    std::env::set_var("HOME", &home);

    let resolved = crate::utils::resolve_bin(tool_name);
    assert_eq!(resolved, fake);

    let _ = std::fs::remove_dir_all(&home);
    std::env::set_var("PATH", old_path);
    std::env::set_var("HOME", old_home);
}

#[test]
#[cfg(target_os = "macos")]
fn resolve_bin_prefers_bundled_resource_dir() {
    let root = std::env::temp_dir().join(format!(
        "ffmpeg-frontend-test-resource-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos()
    ));
    let bin_dir = root.join("bin/macos-arm64");
    let _ = std::fs::create_dir_all(&bin_dir);

    // Provide a fake bundled ffmpeg; use a symlink so it remains executable even
    // if the temp dir is mounted with `noexec`.
    let bundled_ffmpeg = write_fake_tool(&bin_dir, "ffmpeg");

    crate::utils::init_resource_dir(root);

    let resolved = crate::utils::resolve_bin("ffmpeg");
    assert_eq!(resolved, bundled_ffmpeg);
}

// --- parse_fps ---

#[test]
fn parse_fps_normal_fraction() {
    let fps = parse_fps("30000/1001");
    assert!((fps - 29.97).abs() < 0.01);
}

#[test]
fn parse_fps_integer_fraction() {
    assert!((parse_fps("24/1") - 24.0).abs() < f64::EPSILON);
}

#[test]
fn parse_fps_zero_denominator_returns_default() {
    assert!((parse_fps("30/0") - 30.0).abs() < f64::EPSILON);
}

#[test]
fn parse_fps_not_a_fraction_returns_default() {
    assert!((parse_fps("abc") - 30.0).abs() < f64::EPSILON);
}

#[test]
fn parse_fps_empty_returns_default() {
    assert!((parse_fps("") - 30.0).abs() < f64::EPSILON);
}

#[test]
fn parse_fps_with_whitespace() {
    assert!((parse_fps(" 60 / 1 ") - 60.0).abs() < f64::EPSILON);
}

// --- is_heif ---

#[test]
fn is_heif_accepts_heic() {
    assert!(is_heif("/Users/me/photo.heic"));
}

#[test]
fn is_heif_accepts_heif() {
    assert!(is_heif("/tmp/image.heif"));
}

#[test]
fn is_heif_case_insensitive() {
    assert!(is_heif("IMG_1234.HEIC"));
    assert!(is_heif("photo.Heif"));
}

#[test]
fn is_heif_rejects_other_extensions() {
    assert!(!is_heif("photo.jpg"));
    assert!(!is_heif("photo.png"));
    assert!(!is_heif("photo.webp"));
}

#[test]
fn is_heif_rejects_substring_match() {
    assert!(!is_heif("heic_backup.jpg"));
    assert!(!is_heif("my.heif.bak"));
}

// --- orientation_to_vf ---

#[test]
fn orientation_1_needs_no_filter() {
    assert_eq!(orientation_to_vf(1), None);
}

#[test]
fn orientation_2_is_hflip() {
    assert_eq!(orientation_to_vf(2).as_deref(), Some("hflip"));
}

#[test]
fn orientation_3_is_180() {
    assert_eq!(orientation_to_vf(3).as_deref(), Some("hflip,vflip"));
}

#[test]
fn orientation_4_is_vflip() {
    assert_eq!(orientation_to_vf(4).as_deref(), Some("vflip"));
}

#[test]
fn orientation_6_is_90cw() {
    assert_eq!(orientation_to_vf(6).as_deref(), Some("transpose=1"));
}

#[test]
fn orientation_8_is_270cw() {
    assert_eq!(orientation_to_vf(8).as_deref(), Some("transpose=2"));
}

#[test]
fn orientation_invalid_returns_none() {
    assert_eq!(orientation_to_vf(0), None);
    assert_eq!(orientation_to_vf(9), None);
    assert_eq!(orientation_to_vf(255), None);
}

#[test]
fn all_valid_orientations_produce_filters() {
    for o in 2..=8 {
        assert!(
            orientation_to_vf(o).is_some(),
            "orientation {o} should produce a filter"
        );
    }
}

// --- orientation_label ---

#[test]
fn orientation_labels_cover_all_values() {
    let labels: Vec<&str> = (1..=8).map(orientation_label).collect();
    assert_eq!(labels.len(), 8);
    for label in &labels {
        assert_ne!(*label, "Unknown");
    }
}

#[test]
fn orientation_label_unknown_for_invalid() {
    assert_eq!(orientation_label(0), "Unknown");
    assert_eq!(orientation_label(9), "Unknown");
}

// --- build_scale_filter ---

#[test]
fn scale_filter_both_dimensions() {
    assert_eq!(
        build_scale_filter(Some(1920), Some(1080)).as_deref(),
        Some("1920:1080")
    );
}

#[test]
fn scale_filter_width_only() {
    assert_eq!(
        build_scale_filter(Some(800), None).as_deref(),
        Some("800:-2")
    );
}

#[test]
fn scale_filter_height_only() {
    assert_eq!(
        build_scale_filter(None, Some(600)).as_deref(),
        Some("-2:600")
    );
}

#[test]
fn scale_filter_none_when_no_dimensions() {
    assert_eq!(build_scale_filter(None, None), None);
}

#[test]
fn scale_filter_none_when_zero() {
    assert_eq!(build_scale_filter(Some(0), None), None);
    assert_eq!(build_scale_filter(None, Some(0)), None);
    assert_eq!(build_scale_filter(Some(0), Some(0)), None);
}

// --- path_for_cli ---

#[test]
fn path_for_cli_strips_file_prefix() {
    assert_eq!(path_for_cli("file:///Users/me/photo.jpg"), "/Users/me/photo.jpg");
}

#[test]
fn path_for_cli_leaves_plain_path() {
    assert_eq!(path_for_cli("/Users/me/photo.jpg"), "/Users/me/photo.jpg");
}

#[test]
fn path_for_cli_handles_spaces() {
    assert_eq!(
        path_for_cli("file:///Users/me/My Photos/img.jpg"),
        "/Users/me/My Photos/img.jpg"
    );
}

// --- unique_output_path ---

#[test]
fn unique_output_path_returns_original_when_no_conflict() {
    let path = format!(
        "/tmp/ffmpeg-frontend-test-unique-{}.webp",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos()
    );
    assert_eq!(unique_output_path(&path), path);
}

#[test]
fn unique_output_path_appends_number_on_conflict() {
    let dir = std::env::temp_dir().join("ffmpeg-frontend-test-unique");
    let _ = std::fs::create_dir_all(&dir);
    let file = dir.join("photo.webp");
    std::fs::write(&file, b"test").unwrap();

    let result = unique_output_path(&file.to_string_lossy());
    assert!(result.contains("photo (1).webp"), "got: {result}");

    let _ = std::fs::remove_dir_all(&dir);
}

// --- EXIF_READONLY_KEYS ---

#[test]
fn readonly_keys_include_source_file() {
    assert!(EXIF_READONLY_KEYS.contains(&"SourceFile"));
    assert!(EXIF_READONLY_KEYS.contains(&"FileName"));
    assert!(EXIF_READONLY_KEYS.contains(&"Directory"));
}
