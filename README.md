# FFmpeg Frontend

A native desktop app for common FFmpeg tasks: image resize/convert, raster-to-SVG (potrace), video fade in/out and conversion, and metadata/EXIF view and edit. Built with Tauri 2 and React, targeting macOS (including Apple Silicon).

## Architecture

- **Frontend:** React (TypeScript) + Vite, running inside Tauri’s WebView (WKWebView on macOS).
- **Backend:** Rust, handling process spawning and system integration.
- **FFmpeg integration:** FFmpeg and ffprobe are invoked as **CLI tools** (no static linking). The app expects them on the system `PATH`; it does not bundle FFmpeg.

```text
┌─────────────────────────────────────────────────────────┐
│  React UI (Images / Video / SVG / Metadata tabs)        │
│  - File picker (Tauri dialog plugin), drag & drop       │
│  - Options (format, quality, fades, trim, etc.)          │
└─────────────────────┬───────────────────────────────────┘
                      │ invoke()
                      ▼
┌─────────────────────────────────────────────────────────┐
│  Tauri (Rust)                                           │
│  - check_ffmpeg()                                       │
│  - convert_image()  → ffmpeg (or ffmpeg+potrace for SVG) │
│  - get_image_dimensions()                               │
│  - get_video_info() / convert_video() → ffmpeg          │
│  - get_metadata_exif() / write_metadata() → exiftool     │
│  - get_metadata()   → ffprobe (optional)                 │
└─────────────────────┬───────────────────────────────────┘
                      │ std::process::Command
                      ▼
┌─────────────────────────────────────────────────────────┐
│  System: ffmpeg, ffprobe, exiftool; potrace+mkbitmap for SVG │
└─────────────────────────────────────────────────────────┘
```

## Tech stack

- **Tauri 2** – native window, menu, dialogs
- **React 19** + **TypeScript** + **Vite 7**
- **@tauri-apps/plugin-dialog** – open/save file dialogs
- **@tauri-apps/plugin-opener** – open URLs in system browser (e.g. About links)
- **FFmpeg / ffprobe** – used as external CLI only
- **exiftool** – read/write EXIF and metadata
- **potrace** (optional) – for SVG tab (raster → vector); includes `mkbitmap`

## Prerequisites

- **Node.js** (v18+)
- **Rust** (stable)
- **FFmpeg** (including `ffprobe`) on your `PATH`
- **exiftool** on your `PATH` (required for image conversion and for the Metadata tab: view and edit EXIF). See **Install exiftool** below.
- **potrace** (and **mkbitmap**) on your `PATH` only if you use the **SVG** tab (raster → vector). See **SVG** in Usage.

### Install FFmpeg

The app expects `ffmpeg` and `ffprobe` on your `PATH`. For **WebP** image conversion, the build must include the libwebp encoder. Follow these steps in order.

**Step 1 — Check if FFmpeg is available**

```bash
which ffmpeg ffprobe
ffmpeg -version
```

- If both paths are printed and `ffmpeg -version` runs, go to Step 2.
- If either is missing or not found, go to Step 3 and install for your OS first, then run Step 2.

**Step 2 — Check for WebP encoder**

```bash
ffmpeg -encoders 2>/dev/null | grep webp
```

- If you see a line containing **`libwebp`**, you’re done; the app can use WebP.
- If you get **no output**, your current FFmpeg build has no WebP support. Go to Step 3 for your OS and fix it, then run Step 2 again.

**Step 3 — Install or fix FFmpeg (by OS)**

**macOS**

- **Option A — Standard Homebrew:** Run **Step 2** first. Many `brew install ffmpeg` (core) builds already include libwebp. If Step 2 shows `libwebp`, you’re done.
- **Option B — Tap with WebP:** If the core build has no WebP, use the [homebrew-ffmpeg](https://github.com/homebrew-ffmpeg/homebrew-ffmpeg) tap and install **with the WebP option** (see the tap’s [optional options](https://github.com/homebrew-ffmpeg/homebrew-ffmpeg#installing-with-options)):

  1. Uninstall core ffmpeg if installed (so the tap can replace it):

     ```bash
     brew uninstall ffmpeg
     ```

  2. Tap and install with WebP:

     ```bash
     brew tap homebrew-ffmpeg/ffmpeg
     brew install homebrew-ffmpeg/ffmpeg/ffmpeg --with-webp
     ```

  3. Run **Step 2** again. To add WebP to an existing tap install: `brew reinstall homebrew-ffmpeg/ffmpeg/ffmpeg --with-webp`, then run Step 2 again.

**Windows**

- There is no `--with-webp`-style install flag; WebP support depends on the build you install.
1. Install FFmpeg (pick one):
   - **winget:** `winget install ffmpeg` (or `winget install Gyan.FFmpeg.Essentials` for a build that includes libwebp).  
   - **Chocolatey:** `choco install ffmpeg`  
   - **Manual:** [ffmpeg.org](https://ffmpeg.org/download.html) or [gyan.dev](https://www.gyan.dev/ffmpeg/builds/) — add the `bin` folder to your `PATH`.
2. Open a **new** terminal and run **Step 1** and **Step 2** to confirm; Step 2 shows whether your build includes the libwebp encoder. For manual installs (e.g. gyan.dev), prefer the **full** or **essentials** variant for WebP; avoid minimal builds that omit libwebp.

**Linux**

- Package managers do not use a `--with-webp` flag; you get the distro’s default FFmpeg build.
1. Install FFmpeg (pick one for your distro):
   - **Debian / Ubuntu:** `sudo apt update && sudo apt install ffmpeg`
   - **Fedora:** `sudo dnf install ffmpeg`
   - **Arch:** `sudo pacman -S ffmpeg`
2. Most distro packages include libwebp. Run **Step 2** to confirm. If Step 2 shows no WebP, try a “full” or non-minimal ffmpeg package for your distro (names vary), or build FFmpeg from source with `--enable-libwebp`.

### Install exiftool (required for image conversion and Metadata tab)

The app uses **exiftool** to copy EXIF from the source image to the converted file, and to view and edit metadata in the **Metadata** tab. Image conversion and metadata editing are disabled until exiftool is available.

- **macOS:** `brew install exiftool`
- **Windows:** Install from [exiftool.org](https://exiftool.org) (standalone executable) and add it to your `PATH`.
- **Linux:** `sudo apt install libimage-exiftool-perl` (Debian/Ubuntu), `sudo dnf install perl-Image-ExifTool` (Fedora), or `sudo pacman -S perl-image-exiftool` (Arch).

Verify: `exiftool -ver` should print a version number.

## Setup and run

```bash
cd ffmpeg-frontend
npm install
npm run dev
```

(`npm run dev` runs `tauri dev`; you can also use `npm run tauri dev`.)

For a production build:

```bash
npm run tauri build
```

Outputs are under `src-tauri/target/release/bundle/` (e.g. `.app` on macOS).

### Other scripts

- `npm run test` – run TypeScript (Vitest) and Rust tests
- `npm run lint` – ESLint (frontend) and Clippy (Rust)
- `npm run all` – lint, test, and build

## Usage

### Images

- **Select images** – choose one or more image files (PNG, JPEG, WebP, AVIF, HEIC/HEIF, GIF, etc.).
- **Output folder** – optional; defaults to the same directory as the first selected file.
- **Format** – PNG, WebP, AVIF, or JPEG. WebP and AVIF are modern web-friendly.
- **Quality** – 0–100 (for WebP, JPEG, AVIF; not used for PNG).
- **Resize** – optional scale, e.g. `800:-1` (width 800, height auto) or `800:600`.
- **Convert** – runs FFmpeg for each file and reports success/failure in the log.

HEIC/HEIF files are supported as **input** (you can convert them to JPEG, PNG, WebP, etc.); encoding **to** HEIC is not supported.

### SVG

- **SVG** tab – convert raster images (e.g. PNG logos) to vector SVG. Uses **potrace** and **mkbitmap** (both provided by the potrace package). Select images, choose an output folder, optionally enable **Trim**, then **Convert to SVG**. No exiftool required. Install: `brew install potrace` (macOS), or your distro’s `potrace` package (Linux); on Windows, install from [potrace](https://potrace.sourceforge.net/) and ensure `potrace` and `mkbitmap` are on your `PATH`.

### Video

- **Select video** – pick a video file (e.g. MP4, MOV, MKV).
- **Fade in / Fade out** – duration in seconds; applied to both video and audio.
- **Output file** – choose where to save (e.g. `_faded.mp4`).
- **Add fades & convert** – runs FFmpeg with `fade` and `afade` filters and writes the result.

### Metadata

- **Select file** – choose an image or other file (e.g. video, audio) supported by exiftool.
- The app uses **exiftool** to show EXIF and other metadata, grouped by section (camera, date, GPS, etc.). You can **edit** common fields (dates, description, artist, copyright, GPS, etc.) and **Save** to write changes back to the file. exiftool is required for this tab.

## License

This app uses FFmpeg under the [LGPLv2.1](https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html). See the **About** dialog in the app for attribution and a link to the FFmpeg source (https://git.ffmpeg.org/ffmpeg.git).
