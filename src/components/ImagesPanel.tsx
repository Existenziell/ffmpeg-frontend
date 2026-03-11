import { useState, useEffect, useRef } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import { dirname, getOutputPath as buildOutputPath } from "../utils";

const FORMATS = [
	{ id: "png", label: "PNG" },
	{ id: "webp", label: "WebP" },
	{ id: "avif", label: "AVIF" },
	{ id: "jpg", label: "JPEG" },
	{ id: "tiff", label: "TIFF" },
	{ id: "bmp", label: "BMP" },
] as const;

type AnchorId = "nw" | "n" | "ne" | "w" | "c" | "e" | "sw" | "s" | "se";

const ANCHOR_ORDER: AnchorId[] = [
	"nw",
	"n",
	"ne",
	"w",
	"c",
	"e",
	"sw",
	"s",
	"se",
];

interface ImagesPanelProps {
	onSelectionChange?: (
		files: string[],
		defaultOutputDir: string | null,
	) => void;
	exiftoolAvailable?: boolean;
	droppedPaths?: string[] | null;
	onDropConsumed?: () => void;
}

interface ImageDimensions {
	width: number;
	height: number;
}

export function ImagesPanel({
	onSelectionChange,
	exiftoolAvailable = true,
	droppedPaths,
	onDropConsumed,
}: ImagesPanelProps) {
	const [inputPaths, setInputPaths] = useState<string[]>([]);
	const [outputDir, setOutputDir] = useState<string | null>(null);
	const [format, setFormat] = useState<string>("webp");
	const [quality, setQuality] = useState(80);
	const [resizeWidth, setResizeWidth] = useState("");
	const [resizeHeight, setResizeHeight] = useState("");
	const [anchor, setAnchor] = useState<AnchorId>("c");
	const [relativeChange, setRelativeChange] = useState(false);
	const [currentDimensions, setCurrentDimensions] =
		useState<ImageDimensions | null>(null);
	const [dimensionsError, setDimensionsError] = useState<string | null>(null);
	const [running, setRunning] = useState(false);
	const [log, setLog] = useState<{ id: number; message: string }[]>([]);
	const nextLogIdRef = useRef(0);
	const lastFetchedPathRef = useRef<string | null>(null);
	const fetchIdRef = useRef(0);
	const isMountedRef = useRef(true);
	useEffect(() => {
		isMountedRef.current = true;
		return () => {
			isMountedRef.current = false;
		};
	}, []);

	useEffect(() => {
		if (droppedPaths?.length) {
			setInputPaths(droppedPaths);
		}
	}, [droppedPaths]);

	useEffect(() => {
		if (!onSelectionChange) return;
		const defaultDir =
			outputDir ?? (inputPaths[0] ? dirname(inputPaths[0]) : null);
		onSelectionChange(inputPaths, defaultDir);
	}, [inputPaths, outputDir, onSelectionChange]);

	useEffect(() => {
		// Prefer dropped paths when present so consecutive drops each update width/height
		const pathsToUse =
			(droppedPaths?.length ? droppedPaths : inputPaths) ?? [];
		const pathToFetch = pathsToUse[0] ?? null;
		const lastFetched = lastFetchedPathRef.current;
		const skipSamePath = pathToFetch !== null && pathToFetch === lastFetched;

		if (pathsToUse.length === 0) {
			lastFetchedPathRef.current = null;
			setCurrentDimensions(null);
			setDimensionsError(null);
			setResizeWidth("");
			setResizeHeight("");
			if (droppedPaths?.length) onDropConsumed?.();
			return;
		}
		if (skipSamePath) {
			if (droppedPaths?.length) onDropConsumed?.();
			return;
		}
		lastFetchedPathRef.current = pathToFetch;
		const thisFetchId = ++fetchIdRef.current;
		setDimensionsError(null);
		invoke<ImageDimensions>("get_image_dimensions", { path: pathToFetch })
			.then((d) => {
				if (
					isMountedRef.current &&
					thisFetchId === fetchIdRef.current &&
					lastFetchedPathRef.current === pathToFetch
				) {
					setCurrentDimensions(d);
					setResizeWidth(String(d.width));
					setResizeHeight(String(d.height));
				}
			})
			.catch((e) => {
				if (
					isMountedRef.current &&
					thisFetchId === fetchIdRef.current &&
					lastFetchedPathRef.current === pathToFetch
				) {
					setCurrentDimensions(null);
					setDimensionsError(String(e));
					setResizeWidth("");
					setResizeHeight("");
				}
			});
		if (droppedPaths?.length) onDropConsumed?.();
	}, [inputPaths, droppedPaths, onDropConsumed]);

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
						"bmp",
						"heic",
						"heif",
					],
				},
			],
		});
		if (selected) {
			const paths = Array.isArray(selected) ? selected : [selected];
			setInputPaths(
				paths.map((p) =>
					typeof p === "string" ? p : (p as { path: string }).path,
				),
			);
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

	const parseResizeNum = (s: string): number | null => {
		const n = parseInt(s.trim(), 10);
		return s.trim() === "" || Number.isNaN(n) ? null : n;
	};

	const runConvert = async () => {
		if (inputPaths.length === 0) {
			setLog((l) => [...l, { id: nextLogIdRef.current++, message: "Select at least one image." }]);
			return;
		}
		let width: number | null = parseResizeNum(resizeWidth);
		let height: number | null = parseResizeNum(resizeHeight);
		if (
			relativeChange &&
			currentDimensions &&
			(width != null || height != null)
		) {
			const pctW =
				width != null ? (width / 100) * currentDimensions.width : null;
			const pctH =
				height != null ? (height / 100) * currentDimensions.height : null;
			width = pctW != null ? Math.round(pctW) : null;
			height = pctH != null ? Math.round(pctH) : null;
		}
		setRunning(true);
		setLog((l) => [...l, { id: nextLogIdRef.current++, message: `Converting ${inputPaths.length} image(s)...` }]);
		let ok = 0;
		for (const input of inputPaths) {
			const output = buildOutputPath(input, outputDir, format);
			try {
				const actualOutput = await invoke<string>("convert_image", {
					inputPath: input,
					outputPath: output,
					format,
					quality: format === "png" || format === "bmp" ? null : quality,
					width: width ?? null,
					height: height ?? null,
					anchor,
				});
				setLog((l) => [...l, { id: nextLogIdRef.current++, message: `OK: ${input} → ${actualOutput}` }]);
				ok += 1;
			} catch (e) {
				setLog((l) => [...l, { id: nextLogIdRef.current++, message: `Error: ${input} - ${e}` }]);
			}
		}
		setLog((l) => [...l, { id: nextLogIdRef.current++, message: `Done. ${ok}/${inputPaths.length} converted.` }]);
		setRunning(false);
	};

	return (
		<div className="panel">
			{running && (
				<div className="panel-busy-overlay" aria-live="polite">
					<div className="spinner" aria-hidden="true" />
					<span>Converting…</span>
				</div>
			)}
			<div className="panel-actions">
				<button type="button" onClick={pickFiles} disabled={running}>
					Select images
				</button>
				<button type="button" onClick={pickOutputDir} disabled={running}>
					Output folder
				</button>
			</div>
			{!exiftoolAvailable && (
				<p className="panel-exiftool-warning">
					exiftool is required for image conversion (EXIF preservation). Install
					with: <code>brew install exiftool</code>
				</p>
			)}
			{inputPaths.length > 0 && (
				<p className="panel-files">{inputPaths.length} file(s) selected</p>
			)}
			{dimensionsError && (
				<p className="panel-exiftool-warning" role="alert">
					Could not read dimensions: {dimensionsError}
				</p>
			)}
			<div className="panel-options">
				<label>
					Format
					<select
						value={format}
						onChange={(e) => setFormat(e.target.value)}
						disabled={running}
					>
						{FORMATS.map((f) => (
							<option key={f.id} value={f.id}>
								{f.label}
							</option>
						))}
					</select>
				</label>
				{format !== "png" && format !== "bmp" && (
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
				<div className="resize-section">
					<label className="resize-section-row">
						<span className="resize-label">Relative change</span>
						<button
							type="button"
							role="switch"
							aria-checked={relativeChange}
							className={`toggle ${relativeChange ? "toggle-on" : ""}`}
							onClick={() => setRelativeChange((v) => !v)}
							disabled={running}
						/>
					</label>
					<div className="resize-width-height-row">
						<label className="resize-field">
							<span className="resize-label">Width</span>
							<input
								type="text"
								inputMode="numeric"
								placeholder="auto"
								value={resizeWidth}
								onChange={(e) => setResizeWidth(e.target.value)}
								disabled={running}
								className="resize-input"
							/>
						</label>
						<label className="resize-field">
							<span className="resize-label">Height</span>
							<input
								type="text"
								inputMode="numeric"
								placeholder="auto"
								value={resizeHeight}
								onChange={(e) => setResizeHeight(e.target.value)}
								disabled={running}
								className="resize-input"
							/>
						</label>
					</div>
					<fieldset className="resize-section-row" aria-label="Resize anchor">
						<legend className="resize-label">Anchor</legend>
						<div className="anchor-grid">
							{ANCHOR_ORDER.map((id) => (
								<button
									key={id}
									type="button"
									className={`anchor-cell ${anchor === id ? "anchor-cell-selected" : ""}`}
									onClick={() => setAnchor(id)}
									disabled={running}
									aria-pressed={anchor === id}
									aria-label={id}
								/>
							))}
						</div>
					</fieldset>
				</div>
			</div>
			<div className="panel-actions">
				<button
					type="button"
					onClick={runConvert}
					disabled={running || inputPaths.length === 0 || !exiftoolAvailable}
				>
					{running ? "Converting…" : "Convert"}
				</button>
			</div>
			{log.length > 0 && (
				<div className="panel-log">
					{log.map((entry) => (
						<div key={entry.id}>{entry.message}</div>
					))}
				</div>
			)}
		</div>
	);
}
