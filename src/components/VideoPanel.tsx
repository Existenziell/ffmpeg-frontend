import { useState, useEffect, useRef } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import { dirname, basename, stem } from "../utils";

interface VideoPanelProps {
  isActive?: boolean;
  onSelectionChange?: (files: string[], defaultOutputDir: string | null) => void;
  droppedPaths?: string[] | null;
  onDropConsumed?: () => void;
  onBusyChange?: (busy: boolean) => void;
}

export function VideoPanel({
  isActive = true,
  onSelectionChange,
  droppedPaths,
  onDropConsumed,
  onBusyChange,
}: VideoPanelProps) {
  const [inputPath, setInputPath] = useState<string | null>(null);
  const [outputPath, setOutputPath] = useState<string | null>(null);
  const [fadeIn, setFadeIn] = useState(1);
  const [fadeOut, setFadeOut] = useState(1);
  const [duration, setDuration] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const [durationLoading, setDurationLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const durationEffectIdRef = useRef(0);
  const durationLoadingCancelledRef = useRef(false);

  useEffect(() => {
    if (droppedPaths?.length) {
      const path = droppedPaths[0];
      setInputPath(path);
      setOutputPath(`${dirname(path)}/${stem(path)}_faded.mp4`);
      setErrorMessage(null);
      onDropConsumed?.();
    }
  }, [droppedPaths, onDropConsumed]);

  useEffect(() => {
    if (!inputPath) {
      setDuration(null);
      setDurationLoading(false);
      return;
    }
    setDurationLoading(true);
    durationLoadingCancelledRef.current = false;
    const runId = ++durationEffectIdRef.current;
    let minDisplayTimer: ReturnType<typeof setTimeout> | null = null;
    invoke<{ duration_sec: number }>("get_video_info", { path: inputPath })
      .then((info) => runId === durationEffectIdRef.current && setDuration(info.duration_sec))
      .catch(() => runId === durationEffectIdRef.current && setDuration(null))
      .finally(() => {
        if (durationLoadingCancelledRef.current) return;
        minDisplayTimer = setTimeout(() => {
          if (runId === durationEffectIdRef.current) setDurationLoading(false);
        }, 400);
      });
    return () => {
      durationLoadingCancelledRef.current = true;
      if (minDisplayTimer != null) clearTimeout(minDisplayTimer);
    };
  }, [inputPath]);

  useEffect(() => {
    if (!isActive || !onSelectionChange) return;
    const defaultDir = outputPath
      ? dirname(outputPath)
      : inputPath
        ? dirname(inputPath)
        : null;
    onSelectionChange(inputPath ? [inputPath] : [], defaultDir);
  }, [isActive, inputPath, outputPath, onSelectionChange]);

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
      setErrorMessage(null);
    }
  };

  const pickOutput = async () => {
    const selected = await save({
      filters: [{ name: "Video", extensions: ["mp4"] }],
    });
    if (selected) {
      setOutputPath(selected);
      setErrorMessage(null);
    }
  };

  const runConvert = async () => {
    if (!inputPath || !outputPath) return;
    setRunning(true);
    setErrorMessage(null);
    try {
      await invoke<string>("convert_video", {
        inputPath: inputPath,
        outputPath: outputPath,
        fadeInSec: Number(fadeIn),
        fadeOutSec: Number(fadeOut),
        outputFormat: null,
      });
    } catch (e) {
      setErrorMessage(e instanceof Error ? e.message : String(e));
    }
    setRunning(false);
  };

  const busy = running || durationLoading;

  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  return (
    <div className={`panel ${busy ? "panel-busy" : ""}`}>
      <div className="panel-actions">
        <button type="button" onClick={pickFile} disabled={busy}>
          Select video
        </button>
      </div>
      {inputPath === null && (
        <p className="panel-select-hint">
          Select a video or drag and drop it here
        </p>
      )}
      {inputPath && (
        <>
          <div className="video-file-row">
            <span className="video-file-row-name">
              {basename(inputPath)}
              {duration != null && ` (${duration.toFixed(1)}s)`}
            </span>
            <button
              type="button"
              className="video-file-row-remove"
              onClick={() => {
                setInputPath(null);
                setOutputPath(null);
                setErrorMessage(null);
              }}
              disabled={busy}
              aria-label={`Remove ${basename(inputPath)} from selection`}
            >
              ×
            </button>
          </div>
          <div className="panel-options panel-options-below-list">
            <div className="panel-fade-row">
              <label>
                Fade in (seconds)
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={fadeIn}
                  onChange={(e) => setFadeIn(Number(e.target.value))}
                  disabled={busy}
                  className="panel-input-narrow"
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
                  disabled={busy}
                  className="panel-input-narrow"
                />
              </label>
            </div>
            <div className="panel-output-folder">
              <span className="panel-output-folder-label">OUTPUT FILE</span>
              <span className="panel-output-folder-value">
                {outputPath ? basename(outputPath) : "—"}
              </span>
              <button
                type="button"
                onClick={pickOutput}
                disabled={busy}
                className="panel-output-folder-button"
              >
                Change output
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
              className={running ? "primary is-converting" : "primary"}
              onClick={runConvert}
              disabled={busy || !inputPath || !outputPath}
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
          </div>
        </>
      )}
      {!inputPath && errorMessage && (
        <p className="panel-error-message" role="alert">
          {errorMessage}
        </p>
      )}
    </div>
  );
}
