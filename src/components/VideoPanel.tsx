import { useState, useEffect } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import { dirname, basename, stem } from "../utils";

interface VideoPanelProps {
  onSelectionChange?: (files: string[], defaultOutputDir: string | null) => void;
  droppedPaths?: string[] | null;
  onDropConsumed?: () => void;
}

export function VideoPanel({
  onSelectionChange,
  droppedPaths,
  onDropConsumed,
}: VideoPanelProps) {
  const [inputPath, setInputPath] = useState<string | null>(null);
  const [outputPath, setOutputPath] = useState<string | null>(null);
  const [fadeIn, setFadeIn] = useState(1);
  const [fadeOut, setFadeOut] = useState(1);
  const [duration, setDuration] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const [log, setLog] = useState<string[]>([]);

  useEffect(() => {
    if (droppedPaths?.length) {
      const path = droppedPaths[0];
      setInputPath(path);
      setOutputPath(`${dirname(path)}/${stem(path)}_faded.mp4`);
      onDropConsumed?.();
    }
  }, [droppedPaths, onDropConsumed]);

  useEffect(() => {
    if (!inputPath) {
      setDuration(null);
      return;
    }
    invoke<{ duration_sec: number }>("get_video_info", { path: inputPath })
      .then((info) => setDuration(info.duration_sec))
      .catch(() => setDuration(null));
  }, [inputPath]);

  useEffect(() => {
    if (!onSelectionChange) return;
    const defaultDir = outputPath
      ? dirname(outputPath)
      : inputPath
        ? dirname(inputPath)
        : null;
    onSelectionChange(inputPath ? [inputPath] : [], defaultDir);
  }, [inputPath, outputPath, onSelectionChange]);

  const pickFile = async () => {
    const selected = await open({
      multiple: false,
      directory: false,
      filters: [
        { name: "Video", extensions: ["mp4", "mov", "mkv", "webm", "avi"] },
      ],
    });
    if (selected && typeof selected === "string") {
      setInputPath(selected);
      setOutputPath(selected.replace(/\.[^/.]+$/, "") + "_faded.mp4");
    }
  };

  const pickOutput = async () => {
    const selected = await save({
      filters: [{ name: "Video", extensions: ["mp4"] }],
    });
    if (selected) {
      setOutputPath(selected);
    }
  };

  const runConvert = async () => {
    if (!inputPath || !outputPath) {
      setLog((l) => [...l, "Select input and output."]);
      return;
    }
    setRunning(true);
    setLog((l) => [...l, "Converting with fades…"]);
    try {
      const actualOutput = await invoke<string>("convert_video", {
        inputPath: inputPath,
        outputPath: outputPath,
        fadeInSec: Number(fadeIn),
        fadeOutSec: Number(fadeOut),
        outputFormat: null,
      });
      setLog((l) => [...l, `Done: ${actualOutput}`]);
    } catch (e) {
      setLog((l) => [...l, `Error: ${e}`]);
    }
    setRunning(false);
  };

  return (
    <div className="panel">
      {running && (
        <div className="panel-busy-overlay" aria-live="polite">
          <div className="spinner" aria-hidden="true" />
          <span>Converting with fades…</span>
        </div>
      )}
      <div className="panel-actions">
        <button type="button" onClick={pickFile} disabled={running}>
          Select video
        </button>
      </div>
      {inputPath && (
        <p className="panel-files">
          {basename(inputPath)}
          {duration != null && ` (${duration.toFixed(1)}s)`}
        </p>
      )}
      <div className="panel-options">
        <label>
          Fade in (seconds)
          <input
            type="number"
            min={0}
            step={0.5}
            value={fadeIn}
            onChange={(e) => setFadeIn(Number(e.target.value))}
            disabled={running}
          />
        </label>
        <label>
          Fade out (seconds)
          <input
            type="number"
            min={0}
            step={0.5}
            value={fadeOut}
            onChange={(e) => setFadeOut(Number(e.target.value))}
            disabled={running}
          />
        </label>
        <div className="panel-actions">
          <button type="button" onClick={pickOutput} disabled={running}>
            {outputPath ? "Change output" : "Output file"}
          </button>
        </div>
        {outputPath && (
          <p className="panel-files">{basename(outputPath)}</p>
        )}
      </div>
      <div className="panel-actions">
        <button
          type="button"
          className="primary"
          onClick={runConvert}
          disabled={running || !inputPath || !outputPath}
        >
          {running ? "Converting…" : "Add fades & convert"}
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
