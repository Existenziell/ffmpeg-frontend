use std::process::Command;

use std::sync::OnceLock;

static RESOURCE_DIR: OnceLock<std::path::PathBuf> = OnceLock::new();

pub(crate) fn init_resource_dir(dir: std::path::PathBuf) {
    let _ = RESOURCE_DIR.set(dir);
}

fn resource_dir() -> Option<&'static std::path::PathBuf> {
    RESOURCE_DIR.get()
}

/// Resolve path to an executable, checking PATH then common macOS Homebrew locations.
pub(crate) fn resolve_bin(name: &str) -> std::path::PathBuf {
    if let Some(p) = bundled_tool_path(name) {
        return p;
    }
    if which(name).is_some() {
        return std::path::PathBuf::from(name);
    }
    #[cfg(target_os = "macos")]
    {
        for path in macos_candidate_paths(name) {
            if path.exists() {
                return path;
            }
        }
        if let Some(path) = macos_resolve_via_shell(name) {
            if path.exists() {
                return path;
            }
        }
    }
    std::path::PathBuf::from(name)
}

pub(crate) fn tool_command(name: &str) -> Command {
    let bin = resolve_bin(name);
    let mut cmd = Command::new(&bin);

    #[cfg(target_os = "macos")]
    {
        if is_bundled_path(&bin) && name == "exiftool" {
            if let Some(perl5) = bundled_exiftool_perl5_dir() {
                cmd.env("PERL5LIB", perl5);
            }
        }
    }

    cmd
}

fn is_bundled_path(path: &std::path::Path) -> bool {
    resource_dir()
        .is_some_and(|root| path.starts_with(root))
}

fn bundled_tool_path(name: &str) -> Option<std::path::PathBuf> {
    #[cfg(target_os = "macos")]
    {
        let root = resource_dir()?;
        let p = root.join("bin/macos-arm64").join(name);
        if p.exists() {
            return Some(p);
        }
    }
    None
}

#[cfg(target_os = "macos")]
fn bundled_exiftool_perl5_dir() -> Option<std::path::PathBuf> {
    let root = resource_dir()?;
    let p = root.join("bin/macos-arm64/exiftool-perl5");
    p.exists().then_some(p)
}

/// Find executable in PATH (simple check using Command).
fn which(name: &str) -> Option<()> {
    let out = Command::new(name).arg("-version").output().ok()?;
    out.status.success().then_some(())
}

#[cfg(target_os = "macos")]
fn macos_candidate_paths(name: &str) -> Vec<std::path::PathBuf> {
    let mut candidates: Vec<std::path::PathBuf> = Vec::new();

    // Common system-wide install locations.
    for prefix in ["/opt/homebrew/bin", "/usr/local/bin", "/opt/local/bin"] {
        candidates.push(std::path::PathBuf::from(prefix).join(name));
    }

    // Common user-level install locations that GUI apps often do not inherit in PATH.
    if let Ok(home) = std::env::var("HOME") {
        let home = std::path::PathBuf::from(home);
        for rel in [".asdf/shims", ".local/bin", "bin"] {
            candidates.push(home.join(rel).join(name));
        }
    }

    candidates
}

/// Resolve via user's login shell, which typically matches terminal PATH.
///
/// Finder-launched apps on macOS often do not inherit an interactive shell PATH,
/// so this provides a final best-effort fallback.
#[cfg(target_os = "macos")]
fn macos_resolve_via_shell(name: &str) -> Option<std::path::PathBuf> {
    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".to_string());
    let cmd = format!("command -v {name}");
    let out = Command::new(shell).args(["-lc", &cmd]).output().ok()?;
    if !out.status.success() {
        return None;
    }
    let stdout = String::from_utf8(out.stdout).ok()?;
    let first_line = stdout.lines().next()?.trim();
    if first_line.is_empty() {
        return None;
    }
    Some(std::path::PathBuf::from(first_line))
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
