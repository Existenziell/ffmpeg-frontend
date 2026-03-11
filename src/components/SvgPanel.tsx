import { useEffect, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { basename, dirname, getOutputPath } from "../utils";

interface SvgPanelProps {
	isActive?: boolean;
	droppedPaths?: string[] | null;
	onDropConsumed?: () => void;
	onBusyChange?: (busy: boolean) => void;
}

const IMAGE_EXTENSIONS = [
	"png",
	"jpg",
	"jpeg",
	"webp",
	"avif",
	"gif",
	"heic",
	"heif",
];

// 1 pt = 96/72 px (CSS reference pixel)
function ptToPx(pt: number): number {
	return Math.round((pt * 96) / 72);
}

const MARGIN_PRESETS = [
	{ value: "1", pt: 1 },
	{ value: "2", pt: 2 },
	{ value: "3", pt: 3 },
	{ value: "5", pt: 5 },
	{ value: "10", pt: 10 },
].map((p) => ({
	...p,
	label: `${p.pt} pt (${ptToPx(p.pt)} px)`,
}));

export function SvgPanel({
	droppedPaths,
	onDropConsumed,
	onBusyChange,
}: SvgPanelProps) {
	const [inputPaths, setInputPaths] = useState<string[]>([]);
	const [outputDir, setOutputDir] = useState<string | null>(null);
	const [running, setRunning] = useState(false);
	const [convertedPaths, setConvertedPaths] = useState<string[]>([]);
	const [showConvertSuccess, setShowConvertSuccess] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [trim, setTrim] = useState(false);
	const [marginEnabled, setMarginEnabled] = useState(false);
	const [marginPreset, setMarginPreset] = useState("2");
	const convertSuccessTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

	useEffect(() => {
		if (droppedPaths?.length) {
			setInputPaths(droppedPaths);
			setErrorMessage(null);
			onDropConsumed?.();
		}
	}, [droppedPaths, onDropConsumed]);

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
					extensions: IMAGE_EXTENSIONS,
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
			const output = getOutputPath(input, outputDir, "svg");
			try {
				await invoke<string>("convert_image", {
					inputPath: input,
					outputPath: output,
					format: "svg",
					quality: null,
					width: null,
					height: null,
					anchor: "c",
					trim,
					margin: trim && marginEnabled ? Number(marginPreset) : null,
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
			{pathsToUse.length > 0 && (
				<>
					<ul className="image-list" aria-label="Selected images">
						{pathsToUse.map((filePath) => {
							const isConverted = convertedPaths.includes(filePath);
							return (
								<li
									key={filePath}
									className={`image-list-row ${isConverted ? "image-list-row-converted" : ""}`}
								>
									<div className="image-list-row-button">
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
									</div>
									{isConverted && (
										<span
											className="image-list-converted-check"
											role="img"
											aria-label={`${basename(filePath)} converted successfully`}
										>
											<svg
												width="18"
												height="18"
												viewBox="0 0 24 24"
												fill="none"
												stroke="currentColor"
												strokeWidth="2.5"
												strokeLinecap="round"
												strokeLinejoin="round"
												aria-hidden
											>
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
						<div className="panel-options-svg-row">
							<label className="panel-option-checkbox">
								<input
									type="checkbox"
									checked={trim}
									onChange={(e) => setTrim(e.target.checked)}
									disabled={busy}
									aria-label="Trim whitespace from SVG"
								/>
								<span>Trim</span>
							</label>
							{trim && (
								<>
									<label className="panel-option-checkbox">
										<input
											type="checkbox"
											checked={marginEnabled}
											onChange={(e) => setMarginEnabled(e.target.checked)}
											disabled={busy}
											aria-label="Add margin around trimmed SVG"
										/>
										<span>Margin</span>
									</label>
									{marginEnabled && (
										<label className="panel-option-margin-select panel-option-margin-select-inline">
											<select
												value={marginPreset}
												onChange={(e) => setMarginPreset(e.target.value)}
												disabled={busy}
												aria-label="Margin preset (pt), also shown in px"
											>
												{MARGIN_PRESETS.map((p) => (
													<option key={p.value} value={p.value}>
														{p.label}
													</option>
												))}
											</select>
										</label>
									)}
								</>
							)}
						</div>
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
							disabled={busy || pathsToUse.length === 0}
							aria-live={running ? "polite" : undefined}
						>
							{running ? (
								<>
									<span className="convert-indicator-spinner" aria-hidden />
									Converting…
								</>
							) : (
								"Convert to SVG"
							)}
						</button>
						{!running && showConvertSuccess && convertedPaths.length > 0 && !errorMessage && (
							<p className="convert-success-message">
								Converted {convertedPaths.length} image
								{convertedPaths.length === 1 ? "" : "s"} successfully.
							</p>
						)}
					</div>
				</>
			)}
		</div>
	);
}
