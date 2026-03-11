use std::process::Command;

/// Resolve path to an executable, checking PATH then common macOS Homebrew locations.
pub(crate) fn resolve_bin(name: &str) -> std::path::PathBuf {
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

/// Strip file:// prefix so CLI tools get a real filesystem path (e.g. from Tauri dialog).
pub(crate) fn path_for_cli(path: &str) -> &str {
    path.trim_start_matches("file://")
}

/// Given a desired output path, return a path that doesn't already exist
/// by appending (1), (2), etc. if needed.
pub(crate) fn unique_output_path(desired: &str) -> String {
    let path = std::path::Path::new(desired);
    if !path.exists() {
        return desired.to_string();
    }
    let parent = path.parent().unwrap_or(std::path::Path::new("."));
    let stem = path.file_stem().unwrap_or_default().to_string_lossy();
    let ext = path.extension().map(|e| e.to_string_lossy().into_owned());
    let mut n = 1u32;
    loop {
        let candidate = match &ext {
            Some(e) => parent.join(format!("{stem} ({n}).{e}")),
            None => parent.join(format!("{stem} ({n})")),
        };
        if !candidate.exists() {
            return candidate.to_string_lossy().into_owned();
        }
        n += 1;
    }
}
