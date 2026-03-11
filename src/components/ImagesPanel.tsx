import { useState, useEffect } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";

function dirname(path: string): string {
  return path.replace(/\/[^/]+$/, "");
}

const FORMATS = [
  { id: "png", label: "PNG" },
  { id: "webp", label: "WebP" },
  { id: "avif", label: "AVIF" },
  { id: "jpg", label: "JPEG" },
  { id: "tiff", label: "TIFF" },
  { id: "bmp", label: "BMP" },
] as const;

interface ImagesPanelProps {
  onSelectionChange?: (files: string[], defaultOutputDir: string | null) => void;
  exiftoolAvailable?: boolean;
}

export function ImagesPanel({ onSelectionChange, exiftoolAvailable = true }: ImagesPanelProps) {
  const [inputPaths, setInputPaths] = useState<string[]>([]);
  const [outputDir, setOutputDir] = useState<string | null>(null);
  const [format, setFormat] = useState<string>("webp");
  const [quality, setQuality] = useState(80);
  const [scale, setScale] = useState("");
  const [running, setRunning] = useState(false);
  const [log, setLog] = useState<string[]>([]);

  useEffect(() => {
    if (!onSelectionChange) return;
    const defaultDir = outputDir ?? (inputPaths[0] ? dirname(inputPaths[0]) : null);
    onSelectionChange(inputPaths, defaultDir);
  }, [inputPaths, outputDir, onSelectionChange]);

  const pickFiles = async () => {
    const selected = await open({
      multiple: true,
      directory: false,
      filters: [
        {
          name: "Images",
          extensions: ["png", "jpg", "jpeg", "webp", "avif", "gif", "bmp", "heic", "heif"],
        },
      ],
    });
    if (selected) {
      const paths = Array.isArray(selected) ? selected : [selected];
      setInputPaths(
        paths.map((p) => (typeof p === "string" ? p : (p as { path: string }).path))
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

  const getOutputPath = (inputPath: string): string => {
    const dir = outputDir || inputPath.replace(/\/[^/]+$/, "");
    const stem = inputPath.replace(/\.[^/.]+$/, "").replace(/^.*\//, "");
    return `${dir}/${stem}.${format}`;
  };

  const runConvert = async () => {
    if (inputPaths.length === 0) {
      setLog((l) => [...l, "Select at least one image."]);
      return;
    }
    setRunning(true);
    setLog((l) => [...l, `Converting ${inputPaths.length} image(s)...`]);
    let ok = 0;
    for (const input of inputPaths) {
      const output = getOutputPath(input);
      try {
        await invoke("convert_image", {
          inputPath: input,
          outputPath: output,
          format,
          quality: format === "png" || format === "bmp" ? null : quality,
          scale: scale.trim() || null,
        });
        setLog((l) => [...l, `OK: ${input} → ${output}`]);
        ok += 1;
      } catch (e) {
        setLog((l) => [...l, `Error: ${input} - ${e}`]);
      }
    }
    setLog((l) => [...l, `Done. ${ok}/${inputPaths.length} converted.`]);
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
          exiftool is required for image conversion (EXIF preservation). Install with:{" "}
          <code>brew install exiftool</code>
        </p>
      )}
      {inputPaths.length > 0 && (
        <p className="panel-files">{inputPaths.length} file(s) selected</p>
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
        <label>
          Resize (e.g. 800:-1 or 800:600)
          <input
            type="text"
            placeholder="optional"
            value={scale}
            onChange={(e) => setScale(e.target.value)}
            disabled={running}
          />
        </label>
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
          {log.map((line, i) => (
            <div key={i}>{line}</div>
          ))}
        </div>
      )}
    </div>
  );
}
