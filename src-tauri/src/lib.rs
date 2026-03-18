mod ffmpeg_check;
mod image;
mod metadata;
mod utils;
mod video;

use tauri::Manager;

// Re-exports for tests (tests.rs uses `use super::*`)
#[cfg(test)]
pub(crate) use ffmpeg_check::get_version;
#[cfg(test)]
pub(crate) use image::{
    build_scale_filter, is_heif, orientation_label, orientation_to_vf,
};
#[cfg(test)]
pub(crate) use metadata::EXIF_READONLY_KEYS;
#[cfg(test)]
pub(crate) use utils::{path_for_cli, unique_output_path};
#[cfg(test)]
pub(crate) use video::parse_fps;

#[cfg(test)]
mod tests;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let dir = app.path().resource_dir()?;
            utils::init_resource_dir(dir);
            Ok(())
        })
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            ffmpeg_check::check_ffmpeg,
            image::convert_image,
            image::get_image_dimensions,
            video::get_video_info,
            video::convert_video,
            metadata::get_metadata,
            metadata::get_metadata_exif,
            metadata::write_metadata,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
