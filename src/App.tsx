import { useState, useEffect, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ImagesPanel } from "./components/ImagesPanel";
import { VideoPanel } from "./components/VideoPanel";
import { MetadataPanel } from "./components/MetadataPanel";
import "./App.css";

interface FfmpegCheck {
  ffmpeg_available: boolean;
  ffprobe_available: boolean;
  ffmpeg_version: string | null;
  ffprobe_version: string | null;
  exiftool_available: boolean;
}

type TabId = "images" | "video" | "metadata";

const TABS: { id: TabId; label: string }[] = [
  { id: "images", label: "Images" },
  { id: "video", label: "Video" },
  { id: "metadata", label: "Metadata" },
];

function App() {
  const [ffmpegCheck, setFfmpegCheck] = useState<FfmpegCheck | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>("images");
  const [showAbout, setShowAbout] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<string[]>([]);
  const [defaultOutputFolder, setDefaultOutputFolder] = useState<string | null>(null);

  useEffect(() => {
    invoke<FfmpegCheck>("check_ffmpeg")
      .then(setFfmpegCheck)
      .catch((e) => setCheckError(String(e)));
  }, []);

  const onSelectionChange = useCallback(
    (files: string[], outputDir: string | null) => {
      setSelectedFiles(files);
      setDefaultOutputFolder(outputDir);
    },
    []
  );

  const ready =
    ffmpegCheck?.ffmpeg_available && ffmpegCheck?.ffprobe_available;
  const missing = ffmpegCheck && !ready;

  if (checkError) {
    return (
      <main className="app">
        <div className="block-container">
          <p className="error">Failed to check FFmpeg: {checkError}</p>
        </div>
      </main>
    );
  }

  if (missing) {
    return (
      <main className="app">
        <div className="block-container">
          <h1>FFmpeg not found</h1>
          <p className="error">
            This app requires FFmpeg and ffprobe on your PATH.
          </p>
          {!ffmpegCheck?.ffmpeg_available && <p>• ffmpeg is missing.</p>}
          {!ffmpegCheck?.ffprobe_available && <p>• ffprobe is missing.</p>}
          {!ffmpegCheck?.exiftool_available && (
            <p>• exiftool is required for image conversion (EXIF preservation).</p>
          )}
          <p className="hint">
            On macOS, install with: <code>brew install ffmpeg</code>
            {!ffmpegCheck?.exiftool_available && (
              <> and <code>brew install exiftool</code></>
            )}
          </p>
        </div>
      </main>
    );
  }

  if (!ready) {
    return (
      <main className="app">
        <div className="block-container">
          <p>Checking for FFmpeg…</p>
        </div>
      </main>
    );
  }

  return (
    <main className="app">
      {showAbout && (
        <div className="modal-backdrop" onClick={() => setShowAbout(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>About FFmpeg Frontend</h2>
            <p>Version 0.1.0</p>
            <p>
              This software uses libraries from the{" "}
              <a href="https://ffmpeg.org" target="_blank" rel="noreferrer">
                FFmpeg
              </a>{" "}
              project under the{" "}
              <a
                href="https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html"
                target="_blank"
                rel="noreferrer"
              >
                LGPLv2.1
              </a>
              .
            </p>
            <p>
              FFmpeg source code:{" "}
              <a href="https://git.ffmpeg.org/ffmpeg.git" target="_blank" rel="noreferrer">
                https://git.ffmpeg.org/ffmpeg.git
              </a>
            </p>
            <button type="button" className="primary" onClick={() => setShowAbout(false)}>
              Close
            </button>
          </div>
        </div>
      )}
      <header className="header">
        <h1>FFmpeg Frontend</h1>
        <button
          type="button"
          className="about-link"
          onClick={() => setShowAbout(true)}
        >
          About
        </button>
      </header>

      <div className="layout">
        <aside className="sidebar">
          <nav>
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`nav-item ${activeTab === tab.id ? "active" : ""}`}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </nav>
        </aside>

        <div className="layout-body">
          <div className="main">
            <div className="content">
              {activeTab === "images" && (
                <ImagesPanel
                  onSelectionChange={onSelectionChange}
                  exiftoolAvailable={ffmpegCheck?.exiftool_available ?? false}
                />
              )}
              {activeTab === "video" && (
                <VideoPanel onSelectionChange={onSelectionChange} />
              )}
              {activeTab === "metadata" && <MetadataPanel />}
            </div>
          </div>

          {selectedFiles.length > 0 && (
            <aside className="info-panel">
              <section className="info-panel-section">
                <h3 className="info-panel-title">Default output folder</h3>
                <p className="info-panel-value">
                  {defaultOutputFolder ?? "—"}
                </p>
              </section>
              <section className="info-panel-section">
                <h3 className="info-panel-title">File info</h3>
                <ul className="info-panel-file-list">
                  {selectedFiles.map((f) => (
                    <li key={f}>{f.replace(/^.*\//, "")}</li>
                  ))}
                </ul>
              </section>
            </aside>
          )}
        </div>
      </div>
    </main>
  );
}

export default App;
