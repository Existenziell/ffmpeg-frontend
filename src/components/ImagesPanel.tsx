import { useEffect, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { basename, dirname, getOutputPath as buildOutputPath } from "../utils";

const FORMATS = [
	{ id: "png", label: "PNG" },
	{ id: "webp", label: "WebP" },
	{ id: "avif", label: "AVIF" },
	{ id: "jpg", label: "JPEG" },
] as const;

interface ImagesPanelProps {
	isActive?: boolean;
	onSelectionChange?: (
		files: string[],
		defaultOutputDir: string | null,
	) => void;
	exiftoolAvailable?: boolean;
	droppedPaths?: string[] | null;
	onDropConsumed?: () => void;
	onBusyChange?: (busy: boolean) => void;
	focusedPath?: string | null;
	onFocusImage?: (path: string | null) => void;
}

export function ImagesPanel({
	isActive = true,
	onSelectionChange,
	exiftoolAvailable = true,
	droppedPaths,
	onDropConsumed,
	onBusyChange,
	focusedPath = null,
	onFocusImage,
}: ImagesPanelProps) {
	const [inputPaths, setInputPaths] = useState<string[]>([]);
	const [outputDir, setOutputDir] = useState<string | null>(null);
	const [format, setFormat] = useState<string>("webp");
	const [quality, setQuality] = useState(80);
	const [running, setRunning] = useState(false);
	const [convertedPaths, setConvertedPaths] = useState<string[]>([]);
	const [showConvertSuccess, setShowConvertSuccess] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const convertSuccessTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

	useEffect(() => {
		if (droppedPaths?.length) {
			setInputPaths(droppedPaths);
			setErrorMessage(null);
			onDropConsumed?.();
		}
	}, [droppedPaths, onDropConsumed]);

	useEffect(() => {
		if (!isActive || !onSelectionChange) return;
		const defaultDir =
			outputDir ?? (inputPaths[0] ? dirname(inputPaths[0]) : null);
		onSelectionChange(inputPaths, defaultDir);
	}, [isActive, inputPaths, outputDir, onSelectionChange]);

	const pathsToUse = (droppedPaths?.length ? droppedPaths : inputPaths) ?? [];

	const clearConvertSuccessTimer = () => {
		if (convertSuccessTimeoutRef.current !== undefined) {
			clearTimeout(convertSuccessTimeoutRef.current);
			convertSuccessTimeoutRef.current = undefined;
		}
		setShowConvertSuccess(false);
	};

	const removeFromSelection = (path: string) => {
		setInputPaths((prev) => prev.filter((p) => p !== path));
		setConvertedPaths((prev) => prev.filter((p) => p !== path));
		clearConvertSuccessTimer();
	};

	const pickFiles = async () => {
		const selected = await open({
			multiple: true,
			directory: false,
			filters: [
				{
					name: "Images",
					extensions: [
						"png",
						"jpg",
						"jpeg",
						"webp",
						"avif",
						"gif",
						"heic",
						"heif",
					],
				},
			],
		});
		if (selected) {
			const paths = Array.isArray(selected) ? selected : [selected];
			const pathStrings = paths.map((p) =>
				typeof p === "string" ? p : (p as { path: string }).path,
			);
			setInputPaths(pathStrings);
			setConvertedPaths([]);
			setErrorMessage(null);
			clearConvertSuccessTimer();
		}
	};

	const pickOutputDir = async () => {
		const selected = await open({
			multiple: false,
			directory: true,
		});
		if (selected && typeof selected === "string") {
			setOutputDir(selected);
		}
	};

	const runConvert = async () => {
		if (pathsToUse.length === 0) return;
		setRunning(true);
		setConvertedPaths([]);
		setErrorMessage(null);
		clearConvertSuccessTimer();
		const succeeded: string[] = [];
		for (const input of pathsToUse) {
			const output = buildOutputPath(input, outputDir, format);
			try {
				await invoke<string>("convert_image", {
					inputPath: input,
					outputPath: output,
					format,
					quality: format === "png" ? null : quality,
					width: null,
					height: null,
					anchor: "c",
					trim: null,
					margin: null,
				});
				succeeded.push(input);
				setConvertedPaths((prev) => [...prev, input]);
			} catch (e) {
				const msg = e instanceof Error ? e.message : String(e);
				setErrorMessage(`${basename(input)}: ${msg}`);
				break;
			}
		}
		setRunning(false);
		if (succeeded.length > 0) {
			if (convertSuccessTimeoutRef.current !== undefined) {
				clearTimeout(convertSuccessTimeoutRef.current);
			}
			setShowConvertSuccess(true);
			convertSuccessTimeoutRef.current = setTimeout(() => {
				setShowConvertSuccess(false);
				convertSuccessTimeoutRef.current = undefined;
			}, 3000);
		}
	};

	useEffect(() => {
		return () => {
			if (convertSuccessTimeoutRef.current !== undefined) {
				clearTimeout(convertSuccessTimeoutRef.current);
			}
		};
	}, []);

	const busy = running;

	useEffect(() => {
		onBusyChange?.(busy);
	}, [busy, onBusyChange]);

	const effectiveOutputDir =
		outputDir ?? (pathsToUse[0] ? dirname(pathsToUse[0]) : null);

	return (
		<div className={`panel ${busy ? "panel-busy" : ""}`}>
			<div className="panel-actions">
				<button type="button" onClick={pickFiles} disabled={busy}>
					Select images
				</button>
			</div>
			{pathsToUse.length === 0 && (
				<p className="panel-select-hint">
					Select one or more images or drag and drop them here
				</p>
			)}
			{!exiftoolAvailable && (
				<p className="panel-exiftool-warning">
					exiftool is required for image conversion (EXIF preservation). Install
					with: <code>brew install exiftool</code>
				</p>
			)}
			{pathsToUse.length > 0 && (
				<>
					<ul className="image-list" aria-label="Selected images">
						{pathsToUse.map((filePath) => {
							const isFocused = filePath === focusedPath;
							const isConverted = convertedPaths.includes(filePath);
							return (
								<li
									key={filePath}
									className={`image-list-row ${isFocused ? "image-list-row-focused" : ""} ${isConverted ? "image-list-row-converted" : ""}`}
								>
									<button
										type="button"
										className="image-list-row-button"
										onClick={() => onFocusImage?.(filePath)}
										aria-pressed={isFocused}
										aria-label={`View details for ${basename(filePath)}`}
									>
										<span className="image-list-thumb">
											<img
												src={convertFileSrc(filePath)}
												alt=""
												className="image-list-thumb-img"
											/>
										</span>
										<span className="image-list-name">
											{basename(filePath)}
										</span>
									</button>
									{isConverted && (
										<span
											className="image-list-converted-check"
											role="img"
											aria-label={`${basename(filePath)} converted successfully`}
										>
											<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
												<title>Converted</title>
												<polyline points="20 6 9 17 4 12" />
											</svg>
										</span>
									)}
									<button
										type="button"
										className="image-list-remove"
										onClick={(e) => {
											e.stopPropagation();
											removeFromSelection(filePath);
										}}
										aria-label={`Remove ${basename(filePath)} from selection`}
									>
										×
									</button>
								</li>
							);
						})}
					</ul>
					<div className="panel-options panel-options-below-list">
						<div
							className={`option-list ${running ? "option-list-disabled" : ""}`}
							aria-disabled={running}
						>
							<div className="option-list-header">Format</div>
							<div
								className="option-list-options"
								role="listbox"
								aria-label="Format"
								aria-activedescendant={format ? `format-option-${format}` : undefined}
								tabIndex={0}
							>
								{FORMATS.map((f) => {
									const isSelected = format === f.id;
									return (
										<div
											key={f.id}
											id={`format-option-${f.id}`}
											className={`option-list-option ${isSelected ? "selected" : ""}`}
											role="option"
											aria-selected={isSelected}
											tabIndex={isSelected ? 0 : -1}
											onClick={() => !running && setFormat(f.id)}
											onKeyDown={(e) => {
												if (running) return;
												if (e.key === "Enter" || e.key === " ") {
													e.preventDefault();
													setFormat(f.id);
												}
											}}
										>
											<span className="option-list-radio" aria-hidden />
											<span className="option-list-option-label">{f.label}</span>
										</div>
									);
								})}
							</div>
						</div>
						{format !== "png" && (
							<label>
								Quality (0–100)
								<input
									type="range"
									min={0}
									max={100}
									value={quality}
									onChange={(e) => setQuality(Number(e.target.value))}
									disabled={running}
								/>
								<span>{quality}</span>
							</label>
						)}
						<div className="panel-output-folder">
							<span className="panel-output-folder-label">OUTPUT FOLDER</span>
							<span className="panel-output-folder-value">
								{effectiveOutputDir ?? "—"}
							</span>
							<button
								type="button"
								onClick={pickOutputDir}
								disabled={busy}
								className="panel-output-folder-button"
							>
								Choose…
							</button>
						</div>
					</div>
					{errorMessage && (
						<p className="panel-error-message" role="alert">
							{errorMessage}
						</p>
					)}
					<div className="panel-actions panel-actions-convert">
						<button
							type="button"
							className={running ? "is-converting" : undefined}
							onClick={runConvert}
							disabled={busy || pathsToUse.length === 0 || !exiftoolAvailable}
							aria-live={running ? "polite" : undefined}
						>
							{running ? (
								<>
									<span className="convert-indicator-spinner" aria-hidden />
									Converting…
								</>
							) : (
								"Convert"
							)}
						</button>
						{!running && showConvertSuccess && convertedPaths.length > 0 && !errorMessage && (
							<p className="convert-success-message">
								Converted {convertedPaths.length} image{convertedPaths.length === 1 ? "" : "s"} successfully.
							</p>
						)}
					</div>
				</>
			)}
		</div>
	);
}
