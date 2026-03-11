import { useState, useEffect, useCallback } from "react";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { ImagesPanel } from "./components/ImagesPanel";
import { VideoPanel } from "./components/VideoPanel";
import { MetadataPanel } from "./components/MetadataPanel";
import { basename, splitPathsByType } from "./utils";
import "./App.css";

const MAX_PREVIEW_IMAGES = 12;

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
	const [defaultOutputFolder, setDefaultOutputFolder] = useState<string | null>(
		null,
	);
	const [isDraggingOver, setIsDraggingOver] = useState(false);
	const [pendingDrop, setPendingDrop] = useState<string[] | null>(null);

	useEffect(() => {
		invoke<FfmpegCheck>("check_ffmpeg")
			.then(setFfmpegCheck)
			.catch((e) => setCheckError(String(e)));
	}, []);

	const isTauri = Boolean(window.__TAURI_INTERNALS__);

	useEffect(() => {
		if (!isTauri) return;
		let unlisten: (() => void) | null = null;
		getCurrentWebview()
			.onDragDropEvent((event) => {
				const t = event.payload.type;
				if (t === "over") {
					setIsDraggingOver(true);
				} else if (t === "drop") {
					const paths = (event.payload.paths ?? []).map((p: string) =>
						p.startsWith("file://") ? p.slice(7) : p,
					);
					const { imagePaths, videoPaths } = splitPathsByType(paths);
					if (imagePaths.length > 0) {
						setActiveTab("images");
						setPendingDrop(imagePaths);
					} else if (videoPaths.length > 0) {
						setActiveTab("video");
						setPendingDrop([videoPaths[0]]);
					}
					setIsDraggingOver(false);
				} else {
					setIsDraggingOver(false);
				}
			})
			.then((fn) => {
				unlisten = fn;
			});
		return () => {
			unlisten?.();
		};
	}, [isTauri]);

	const onSelectionChange = useCallback(
		(files: string[], outputDir: string | null) => {
			setSelectedFiles(files);
			setDefaultOutputFolder(outputDir);
		},
		[],
	);

	const ready = ffmpegCheck?.ffmpeg_available && ffmpegCheck?.ffprobe_available;
	const missing = ffmpegCheck && !ready;

	if (!isTauri) {
		return (
			<main className="app">
				<div className="block-container">
					<h1>Browser not supported</h1>
					<p>
						This is a <strong>Tauri desktop app</strong>. It can't run in a
						regular browser.
					</p>
					<p style={{ margin: "1em 0" }}>
						The Tauri runtime (<code>window.__TAURI_INTERNALS__</code>) is only
						available inside the native Tauri webview window, which opens
						automatically when you run <code>tauri dev</code>.
					</p>
					<p className="hint">
						Close this browser tab and use the Tauri window instead.
					</p>
				</div>
			</main>
		);
	}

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
						<p>
							• exiftool is required for image conversion (EXIF preservation).
						</p>
					)}
					<p className="hint">
						On macOS, install with: <code>brew install ffmpeg</code>
						{!ffmpegCheck?.exiftool_available && (
							<>
								{" "}
								and <code>brew install exiftool</code>
							</>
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
				<button
					type="button"
					className="modal-backdrop"
					onClick={() => setShowAbout(false)}
					aria-label="Close modal"
				>
					<div
						className="modal"
						role="dialog"
						aria-modal="true"
						aria-labelledby="about-title"
						onClick={(e) => e.stopPropagation()}
						onKeyDown={(e) => e.stopPropagation()}
					>
						<h2 id="about-title">About FFmpeg Frontend</h2>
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
							<a
								href="https://git.ffmpeg.org/ffmpeg.git"
								target="_blank"
								rel="noreferrer"
							>
								https://git.ffmpeg.org/ffmpeg.git
							</a>
						</p>
						<button
							type="button"
							className="primary"
							onClick={() => setShowAbout(false)}
						>
							Close
						</button>
					</div>
				</button>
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

			<div className="layout-wrapper">
				{isDraggingOver && (
					<div className="paste-area" aria-live="polite">
						Drop files here — images and videos
					</div>
				)}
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
										droppedPaths={pendingDrop}
										onDropConsumed={() => setPendingDrop(null)}
									/>
								)}
								{activeTab === "video" && (
									<VideoPanel
										onSelectionChange={onSelectionChange}
										droppedPaths={pendingDrop}
										onDropConsumed={() => setPendingDrop(null)}
									/>
								)}
								{activeTab === "metadata" && <MetadataPanel />}
							</div>
						</div>

						{selectedFiles.length > 0 && activeTab !== "metadata" && (
							<aside className="info-panel">
								<section className="info-panel-section">
									<h3 className="info-panel-title">Output folder</h3>
									<p className="info-panel-value">
										{defaultOutputFolder ?? "—"}
									</p>
								</section>
								{activeTab === "images" && (
									<section className="info-panel-section">
										<h3 className="info-panel-title">Previews</h3>
										<div className="info-panel-previews">
											{selectedFiles
												.slice(0, MAX_PREVIEW_IMAGES)
												.map((filePath) => (
													<figure
														key={filePath}
														className="info-panel-preview-item"
													>
														<img
															src={convertFileSrc(filePath)}
															alt=""
															className="info-panel-preview-img"
														/>
														<figcaption className="info-panel-preview-caption">
															{basename(filePath)}
														</figcaption>
													</figure>
												))}
											{selectedFiles.length > MAX_PREVIEW_IMAGES && (
												<p className="info-panel-muted">
													and {selectedFiles.length - MAX_PREVIEW_IMAGES} more
												</p>
											)}
										</div>
									</section>
								)}
							</aside>
						)}
					</div>
				</div>
			</div>
		</main>
	);
}

export default App;
