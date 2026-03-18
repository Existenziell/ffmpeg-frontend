import { useState, useCallback, useRef } from "react";
import { About } from "@/components/About";
import { Header } from "@/components/Header";
import { InfoPanel } from "@/components/InfoPanel";
import { Nav } from "@/components/Nav";
import { ImagesPanel } from "@/components/ImagesPanel";
import { VideoPanel } from "@/components/VideoPanel";
import { SvgPanel } from "@/components/SvgPanel";
import { MetadataPanel } from "@/components/MetadataPanel";
import { TabId } from "@/constants";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { useFfmpegCheck } from "@/hooks/useFfmpegCheck";
import { useDragDrop } from "@/hooks/useDragDrop";
import { useFocusedImageSync } from "@/hooks/useFocusedImageSync";
import { usePreviewDimensions } from "@/hooks/usePreviewDimensions";
import { useFocusedImageExif } from "@/hooks/useFocusedImageExif";
import { useVideoInfo } from "@/hooks/useVideoInfo";
import "@/App.css";

function App() {
	const [activeTab, setActiveTab] = useState<TabId>("images");
	const activeTabRef = useRef(activeTab);
	activeTabRef.current = activeTab;

	const [showAbout, setShowAbout] = useState(false);
	const [selectedFiles, setSelectedFiles] = useState<string[]>([]);
	const [imagesBusy, setImagesBusy] = useState(false);
	const [videoBusy, setVideoBusy] = useState(false);
	const [svgBusy, setSvgBusy] = useState(false);
	const [metadataBusy, setMetadataBusy] = useState(false);
	const [focusedImagePath, setFocusedImagePath] = useState<string | null>(null);

	const isTauri = Boolean(window.__TAURI_INTERNALS__);

	const { ffmpegCheck, checkError } = useFfmpegCheck();
	const { isDraggingOver, pendingDrop, setPendingDrop } = useDragDrop(
		isTauri,
		activeTabRef,
		setActiveTab,
	);

	useFocusedImageSync(
		activeTab,
		selectedFiles,
		focusedImagePath,
		setFocusedImagePath,
	);

	const previewDimensions = usePreviewDimensions(
		activeTab,
		selectedFiles,
		focusedImagePath,
	);
	const focusedImageExif = useFocusedImageExif(focusedImagePath);
	const { videoDuration, videoFileSize, videoFormat } = useVideoInfo(
		activeTab,
		selectedFiles,
	);

	const appBusy = imagesBusy || videoBusy || svgBusy || metadataBusy;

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
					{(ffmpegCheck?.ffmpeg_path ||
						ffmpegCheck?.ffprobe_path ||
						ffmpegCheck?.exiftool_path) && (
						<div className="hint" style={{ marginTop: "1em" }}>
							<p style={{ marginBottom: "0.25em" }}>
								Resolved binary paths (what the app tried to run):
							</p>
							{ffmpegCheck?.ffmpeg_path && (
								<p>
									<code>ffmpeg</code>: <code>{ffmpegCheck.ffmpeg_path}</code>
								</p>
							)}
							{ffmpegCheck?.ffprobe_path && (
								<p>
									<code>ffprobe</code>: <code>{ffmpegCheck.ffprobe_path}</code>
								</p>
							)}
							{ffmpegCheck?.exiftool_path && (
								<p>
									<code>exiftool</code>: <code>{ffmpegCheck.exiftool_path}</code>
								</p>
							)}
						</div>
					)}
					{(ffmpegCheck?.ffmpeg_error ||
						ffmpegCheck?.ffprobe_error ||
						ffmpegCheck?.exiftool_error) && (
						<div className="hint" style={{ marginTop: "0.75em" }}>
							<p style={{ marginBottom: "0.25em" }}>Details:</p>
							{ffmpegCheck?.ffmpeg_error && (
								<p>
									<code>ffmpeg</code> error: {ffmpegCheck.ffmpeg_error}
								</p>
							)}
							{ffmpegCheck?.ffprobe_error && (
								<p>
									<code>ffprobe</code> error: {ffmpegCheck.ffprobe_error}
								</p>
							)}
							{ffmpegCheck?.exiftool_error && (
								<p>
									<code>exiftool</code> error: {ffmpegCheck.exiftool_error}
								</p>
							)}
						</div>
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
					<p className="hint">
						Note: apps launched from Finder do not always inherit your shell
						PATH. If you installed FFmpeg via asdf or another tool that uses
						shims, reinstall via Homebrew or ensure the binaries are available in
						a standard location like <code>/opt/homebrew/bin</code>.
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
		<ThemeProvider>
			<main className="app">
				<About open={showAbout} onClose={() => setShowAbout(false)} />
				<Header appBusy={appBusy} onAboutClick={() => setShowAbout(true)} />
			<div className="layout-wrapper">
				{isDraggingOver && (
					<div className="paste-area" aria-live="polite">
						Drop files here — images and videos
					</div>
				)}
				<div className="layout" aria-hidden={appBusy}>
					<Nav
						activeTab={activeTab}
						appBusy={appBusy}
						onTabChange={setActiveTab}
					/>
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

						<InfoPanel
							activeTab={activeTab}
							focusedImagePath={focusedImagePath}
							focusedImageExif={focusedImageExif}
							previewDimensions={previewDimensions}
							selectedFiles={selectedFiles}
							videoFileSize={videoFileSize}
							videoDuration={videoDuration}
							videoFormat={videoFormat}
						/>
					</div>
				</div>
			</div>
			</main>
		</ThemeProvider>
	);
}

export default App;
