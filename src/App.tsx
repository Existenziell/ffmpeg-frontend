import { useState, useEffect, useCallback, useRef } from "react";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { ImagesPanel } from "./components/ImagesPanel";
import { VideoPanel } from "./components/VideoPanel";
import { SvgPanel } from "./components/SvgPanel";
import { MetadataPanel } from "./components/MetadataPanel";
import { basename, splitPathsByType } from "./utils";
import "./App.css";

const MAX_PREVIEW_IMAGES = 12;

/** Parse DMS string or decimal to decimal degrees. */
function parseDmsToDecimal(dms: string): number | null {
	const trimmed = dms.trim();
	const num = Number(trimmed);
	if (!Number.isNaN(num) && trimmed !== "") return num;
	const m = trimmed.match(/^(\d+)\s*deg\s*(\d+)['']\s*([\d.]+)/);
	if (m)
		return (
			parseInt(m[1], 10) + parseInt(m[2], 10) / 60 + parseFloat(m[3]) / 3600
		);
	return null;
}

/** Format decimal degrees as DMS with direction (e.g. 48 deg 53' 20.00" N). */
function decimalToDms(decimal: number, isLatitude: boolean): string {
	const abs = Math.abs(decimal);
	const d = Math.floor(abs);
	const m = Math.floor((abs - d) * 60);
	const s = (abs - d - m / 60) * 3600;
	const ref = isLatitude
		? decimal >= 0
			? "N"
			: "S"
		: decimal >= 0
			? "E"
			: "W";
	return `${d} deg ${m}' ${s.toFixed(2)}" ${ref}`;
}

function isNegativeRef(ref: string): boolean {
	const r = ref.trim().toLowerCase();
	return r === "s" || r === "south" || r === "w" || r === "west";
}

/** Format one GPS coordinate for info panel: "decimal (DMS ref)". */
function formatGpsLine(
	exif: Record<string, string>,
	key: "GPSLatitude" | "GPSLongitude",
	refKey: "GPSLatitudeRef" | "GPSLongitudeRef",
	isLat: boolean,
): string | null {
	const raw = exif[key]?.trim();
	const ref = exif[refKey]?.trim() || (isLat ? "N" : "E");
	if (!raw) return null;
	const dec = parseDmsToDecimal(raw);
	if (dec === null) return null;
	const signed = isNegativeRef(ref) ? -dec : dec;
	const dms = decimalToDms(signed, isLat);
	return `${signed.toFixed(3)} (${dms})`;
}

const EXIF_ORIENTATION_LABELS: Record<string, string> = {
	1: "Horizontal (normal)",
	2: "Mirror horizontal",
	3: "Rotate 180",
	4: "Mirror vertical",
	5: "Mirror horizontal + Rotate 270 CW",
	6: "Rotate 90 CW",
	7: "Mirror horizontal + Rotate 90 CW",
	8: "Rotate 270 CW",
};

interface FfmpegCheck {
	ffmpeg_available: boolean;
	ffprobe_available: boolean;
	ffmpeg_version: string | null;
	ffprobe_version: string | null;
	exiftool_available: boolean;
}

type TabId = "images" | "video" | "svg" | "metadata";

const TABS: { id: TabId; label: string }[] = [
	{ id: "images", label: "Images" },
	{ id: "video", label: "Video" },
	{ id: "svg", label: "SVG" },
	{ id: "metadata", label: "Metadata" },
];

type Theme = "light" | "dark";

function getStoredTheme(): Theme {
	const stored = localStorage.getItem("theme");
	return stored === "dark" || stored === "light" ? stored : "light";
}

function App() {
	const [ffmpegCheck, setFfmpegCheck] = useState<FfmpegCheck | null>(null);
	const [checkError, setCheckError] = useState<string | null>(null);
	const [activeTab, setActiveTab] = useState<TabId>("images");
	const [showAbout, setShowAbout] = useState(false);
	const [theme, setTheme] = useState<Theme>(getStoredTheme);
	const [selectedFiles, setSelectedFiles] = useState<string[]>([]);
	const [isDraggingOver, setIsDraggingOver] = useState(false);
	const [pendingDrop, setPendingDrop] = useState<string[] | null>(null);
	const [previewDimensions, setPreviewDimensions] = useState<
		Record<string, { width: number; height: number } | null>
	>({});
	const [imagesBusy, setImagesBusy] = useState(false);
	const [videoBusy, setVideoBusy] = useState(false);
	const [svgBusy, setSvgBusy] = useState(false);
	const [metadataBusy, setMetadataBusy] = useState(false);
	const [focusedImagePath, setFocusedImagePath] = useState<string | null>(null);
	const [focusedImageExif, setFocusedImageExif] = useState<Record<
		string,
		string
	> | null>(null);
	const [videoDuration, setVideoDuration] = useState<number | null>(null);
	const activeTabRef = useRef(activeTab);
	activeTabRef.current = activeTab;
	const dimensionsCacheRef = useRef<
		Record<string, { width: number; height: number } | null>
	>({});
	const videoDurationCacheRef = useRef<Record<string, number>>({});
	const exifCacheRef = useRef<Record<string, Record<string, string>>>({});
	const appBusy = imagesBusy || videoBusy || svgBusy || metadataBusy;

	useEffect(() => {
		if (activeTab !== "images") return;
		if (selectedFiles.length === 0) {
			setFocusedImagePath(null);
			return;
		}
		if (selectedFiles.length === 1) {
			setFocusedImagePath(selectedFiles[0]);
			return;
		}
		if (
			focusedImagePath !== null &&
			!selectedFiles.includes(focusedImagePath)
		) {
			setFocusedImagePath(null);
		}
	}, [activeTab, selectedFiles, focusedImagePath]);

	useEffect(() => {
		if (selectedFiles.length === 0) {
			setPreviewDimensions({});
			return;
		}
		if (activeTab !== "images") {
			return;
		}
		const basePaths = selectedFiles.slice(0, MAX_PREVIEW_IMAGES);
		const paths =
			focusedImagePath && !basePaths.includes(focusedImagePath)
				? [...basePaths, focusedImagePath]
				: basePaths;
		const cache = dimensionsCacheRef.current;
		const pathsToFetch = paths.filter((p) => cache[p] === undefined);
		const next: Record<string, { width: number; height: number } | null> = {};
		for (const p of paths) {
			if (cache[p] !== undefined) next[p] = cache[p];
		}
		if (pathsToFetch.length === 0) {
			setPreviewDimensions(next);
			return;
		}
		let cancelled = false;
		Promise.all(
			pathsToFetch.map(async (path) => {
				try {
					const d = await invoke<{ width: number; height: number }>(
						"get_image_dimensions",
						{ path },
					);
					return { path, dimensions: d } as const;
				} catch {
					return { path, dimensions: null } as const;
				}
			}),
		).then((results) => {
			if (cancelled) return;
			const nextCopy = { ...next };
			for (const { path, dimensions } of results) {
				dimensionsCacheRef.current[path] = dimensions;
				nextCopy[path] = dimensions;
			}
			setPreviewDimensions(nextCopy);
		});
		return () => {
			cancelled = true;
		};
	}, [activeTab, selectedFiles, focusedImagePath]);

	useEffect(() => {
		if (focusedImagePath === null) {
			setFocusedImageExif(null);
			return;
		}
		const cached = exifCacheRef.current[focusedImagePath];
		if (cached !== undefined) {
			setFocusedImageExif(cached);
			return;
		}
		let cancelled = false;
		invoke<string>("get_metadata_exif", { path: focusedImagePath })
			.then((raw) => {
				if (cancelled) return;
				try {
					const arr = JSON.parse(raw) as Record<string, unknown>[];
					const obj = arr[0];
					if (obj && typeof obj === "object") {
						const entries: Record<string, string> = {};
						for (const [k, v] of Object.entries(obj)) {
							entries[k] = v != null ? String(v) : "";
						}
						exifCacheRef.current[focusedImagePath] = entries;
						setFocusedImageExif(entries);
					} else {
						setFocusedImageExif(null);
					}
				} catch {
					setFocusedImageExif(null);
				}
			})
			.catch(() => {
				if (!cancelled) setFocusedImageExif(null);
			});
		return () => {
			cancelled = true;
		};
	}, [focusedImagePath]);

	useEffect(() => {
		if (activeTab !== "video" || selectedFiles.length !== 1) {
			setVideoDuration(null);
			return;
		}
		const path = selectedFiles[0];
		const cached = videoDurationCacheRef.current[path];
		if (cached !== undefined) {
			setVideoDuration(cached);
			return;
		}
		let cancelled = false;
		invoke<{ duration_sec: number }>("get_video_info", { path })
			.then((info) => {
				if (cancelled) return;
				videoDurationCacheRef.current[path] = info.duration_sec;
				setVideoDuration(info.duration_sec);
			})
			.catch(() => {
				if (!cancelled) setVideoDuration(null);
			});
		return () => {
			cancelled = true;
		};
	}, [activeTab, selectedFiles]);

	useEffect(() => {
		invoke<FfmpegCheck>("check_ffmpeg")
			.then(setFfmpegCheck)
			.catch((e) => setCheckError(String(e)));
	}, []);

	useEffect(() => {
		document.documentElement.setAttribute("data-theme", theme);
		localStorage.setItem("theme", theme);
	}, [theme]);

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
					const currentTab = activeTabRef.current;
					if (currentTab === "metadata") {
						const metaPaths = [...imagePaths, ...videoPaths];
						if (metaPaths.length > 0) {
							setPendingDrop(metaPaths);
						}
					} else if (imagePaths.length > 0) {
						setPendingDrop(imagePaths);
						if (currentTab !== "svg") setActiveTab("images");
					} else if (videoPaths.length > 0) {
						setPendingDrop([videoPaths[0]]);
						setActiveTab("video");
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

	const onSelectionChange = useCallback((files: string[]) => {
		setSelectedFiles(files);
	}, []);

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
				{appBusy && (
					<span className="header-working" aria-live="polite">
						Working…
					</span>
				)}
				<div className="header-actions">
					<button
						type="button"
						className="theme-toggle"
						onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
						aria-label={
							theme === "light"
								? "Switch to dark theme"
								: "Switch to light theme"
						}
						title={theme === "light" ? "Dark mode" : "Light mode"}
					>
						{theme === "light" ? (
							<svg
								className="theme-toggle-icon"
								width="18"
								height="18"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								strokeWidth="2"
								strokeLinecap="round"
								strokeLinejoin="round"
								aria-hidden
							>
								<title>Moon</title>
								<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
							</svg>
						) : (
							<svg
								className="theme-toggle-icon"
								width="18"
								height="18"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								strokeWidth="2"
								strokeLinecap="round"
								strokeLinejoin="round"
								aria-hidden
							>
								<title>Sun</title>
								<circle cx="12" cy="12" r="5" />
								<line x1="12" y1="1" x2="12" y2="3" />
								<line x1="12" y1="21" x2="12" y2="23" />
								<line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
								<line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
								<line x1="1" y1="12" x2="3" y2="12" />
								<line x1="21" y1="12" x2="23" y2="12" />
								<line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
								<line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
							</svg>
						)}
					</button>
					<button
						type="button"
						className="about-link"
						onClick={() => setShowAbout(true)}
					>
						About
					</button>
				</div>
			</header>

			<div className="layout-wrapper">
				{isDraggingOver && (
					<div className="paste-area" aria-live="polite">
						Drop files here — images and videos
					</div>
				)}
				<div className="layout" aria-hidden={appBusy}>
					<aside className="sidebar">
						<nav>
							{TABS.map((tab) => (
								<button
									key={tab.id}
									type="button"
									className={`nav-item ${activeTab === tab.id ? "active" : ""} ${appBusy ? "nav-item-disabled" : ""}`}
									onClick={() => !appBusy && setActiveTab(tab.id)}
									disabled={appBusy}
								>
									{tab.label}
								</button>
							))}
						</nav>
					</aside>

					<div className="layout-body">
						<div className="main">
							<div className="content">
								<div
									className={`tab-panel ${activeTab === "images" ? "tab-panel-active" : ""}`}
									aria-hidden={activeTab !== "images"}
								>
									<ImagesPanel
										isActive={activeTab === "images"}
										onSelectionChange={onSelectionChange}
										exiftoolAvailable={ffmpegCheck?.exiftool_available ?? false}
										droppedPaths={activeTab === "images" ? pendingDrop : null}
										onDropConsumed={() => setPendingDrop(null)}
										onBusyChange={setImagesBusy}
										focusedPath={focusedImagePath}
										onFocusImage={setFocusedImagePath}
									/>
								</div>
								<div
									className={`tab-panel ${activeTab === "video" ? "tab-panel-active" : ""}`}
									aria-hidden={activeTab !== "video"}
								>
									<VideoPanel
										isActive={activeTab === "video"}
										onSelectionChange={onSelectionChange}
										droppedPaths={activeTab === "video" ? pendingDrop : null}
										onDropConsumed={() => setPendingDrop(null)}
										onBusyChange={setVideoBusy}
									/>
								</div>
								<div
									className={`tab-panel ${activeTab === "svg" ? "tab-panel-active" : ""}`}
									aria-hidden={activeTab !== "svg"}
								>
									<SvgPanel
										isActive={activeTab === "svg"}
										droppedPaths={activeTab === "svg" ? pendingDrop : null}
										onDropConsumed={() => setPendingDrop(null)}
										onBusyChange={setSvgBusy}
									/>
								</div>
								<div
									className={`tab-panel ${activeTab === "metadata" ? "tab-panel-active" : ""}`}
									aria-hidden={activeTab !== "metadata"}
								>
									<MetadataPanel
										droppedPaths={activeTab === "metadata" ? pendingDrop : null}
										onDropConsumed={() => setPendingDrop(null)}
										onBusyChange={setMetadataBusy}
									/>
								</div>
							</div>
						</div>

						{(activeTab === "images" && focusedImagePath !== null) ||
						(activeTab === "video" && selectedFiles.length === 1) ? (
							<aside className="info-panel">
								{activeTab === "images" && focusedImagePath !== null ? (
									<section className="info-panel-section info-panel-detail">
										<div className="info-panel-detail-preview-wrap">
											<img
												src={convertFileSrc(focusedImagePath)}
												alt=""
												className="info-panel-detail-preview-img"
											/>
										</div>
										<p className="info-panel-detail-name">
											{basename(focusedImagePath)}
										</p>
										{previewDimensions[focusedImagePath] &&
											(() => {
												const d = previewDimensions[focusedImagePath];
												return d ? (
													<p className="info-panel-detail-meta">
														<span className="info-panel-detail-label">
															Dimensions
														</span>{" "}
														{d.width}×{d.height}
													</p>
												) : null;
											})()}
										{focusedImageExif && (
											<>
												{(focusedImageExif["DateTimeOriginal"] ||
													focusedImageExif["CreateDate"] ||
													focusedImageExif["ModifyDate"]) && (
													<p className="info-panel-detail-meta">
														<span className="info-panel-detail-label">Date</span>{" "}
														{focusedImageExif["DateTimeOriginal"] ||
															focusedImageExif["CreateDate"] ||
															focusedImageExif["ModifyDate"]}
													</p>
												)}
												{formatGpsLine(
													focusedImageExif,
													"GPSLatitude",
													"GPSLatitudeRef",
													true,
												) != null && (
													<p className="info-panel-detail-meta">
														<span className="info-panel-detail-label">Lat</span>{" "}
														{formatGpsLine(
															focusedImageExif,
															"GPSLatitude",
															"GPSLatitudeRef",
															true,
														)}
													</p>
												)}
												{formatGpsLine(
													focusedImageExif,
													"GPSLongitude",
													"GPSLongitudeRef",
													false,
												) != null && (
													<p className="info-panel-detail-meta">
														<span className="info-panel-detail-label">Long</span>{" "}
														{formatGpsLine(
															focusedImageExif,
															"GPSLongitude",
															"GPSLongitudeRef",
															false,
														)}
													</p>
												)}
												{focusedImageExif.Orientation != null &&
													focusedImageExif.Orientation !== "" &&
													focusedImageExif.Orientation !== "1" && (
														<p className="info-panel-detail-meta">
															{EXIF_ORIENTATION_LABELS[
																focusedImageExif.Orientation
															] ?? `${focusedImageExif.Orientation}`}
														</p>
													)}
											</>
										)}
									</section>
								) : activeTab === "video" && selectedFiles.length === 1 ? (
									<section className="info-panel-section info-panel-detail">
										<div className="info-panel-detail-preview-wrap">
											<video
												src={convertFileSrc(selectedFiles[0])}
												controls
												className="info-panel-detail-preview-video"
												preload="metadata"
											/>
										</div>
										<p className="info-panel-detail-name">
											{basename(selectedFiles[0])}
										</p>
										{videoDuration != null && (
											<p className="info-panel-detail-meta">
												<span className="info-panel-detail-label">Duration</span>{" "}
												{videoDuration.toFixed(1)}s
											</p>
										)}
									</section>
								) : null}
							</aside>
						) : null}
					</div>
				</div>
			</div>
		</main>
	);
}

export default App;
