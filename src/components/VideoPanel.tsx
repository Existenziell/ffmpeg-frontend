import { useState, useEffect, useRef } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import { VIDEO_OUTPUT_FORMATS } from "@/constants";
import type { VideoPanelProps } from "@/types";
import { dirname, basename, stem } from "@/utils";

function getDefaultOutputPath(inputPath: string, formatId: string): string {
  const format = VIDEO_OUTPUT_FORMATS.find((f) => f.id === formatId);
  const ext = format?.ext ?? "mp4";
  return `${dirname(inputPath)}/${stem(inputPath)}_faded.${ext}`;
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
  const [outputFormat, setOutputFormat] = useState<string>("mp4");
  const [quality, setQuality] = useState(80);
  const [fadeEnabled, setFadeEnabled] = useState(false);
  const [fadeIn, setFadeIn] = useState(2);
  const [fadeOut, setFadeOut] = useState(2);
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
      setOutputPath(getDefaultOutputPath(path, outputFormat));
      setErrorMessage(null);
      onDropConsumed?.();
    }
  }, [droppedPaths, onDropConsumed, outputFormat]);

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

  const handleOutputFormatChange = (formatId: string) => {
    setOutputFormat(formatId);
    if (inputPath) {
      setOutputPath(getDefaultOutputPath(inputPath, formatId));
    }
  };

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
      setOutputPath(getDefaultOutputPath(selected, outputFormat));
      setErrorMessage(null);
    }
  };

  const pickOutput = async () => {
    const format = VIDEO_OUTPUT_FORMATS.find((f) => f.id === outputFormat);
    const ext = format?.ext ?? "mp4";
    const selected = await save({
      filters: [{ name: "Video", extensions: [ext] }],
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
        fadeInSec: fadeEnabled ? Number(fadeIn) : 0,
        fadeOutSec: fadeEnabled ? Number(fadeOut) : 0,
        outputFormat: outputFormat,
        quality: quality,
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
              <label className="panel-option-checkbox">
                <input
                  type="checkbox"
                  checked={fadeEnabled}
                  onChange={(e) => setFadeEnabled(e.target.checked)}
                  disabled={busy}
                />
                Add Fade in/out
              </label>
              {fadeEnabled && (
                <>
                  <label>
                    <input
                      type="number"
                      min={0}
                      step={0.5}
                      value={fadeIn}
                      onChange={(e) => setFadeIn(Number(e.target.value))}
                      disabled={busy}
                      className="panel-input-narrow"
                    />
                    Fade in (seconds)
                  </label>
                  <label>
                    <input
                      type="number"
                      min={0}
                      step={0.5}
                      value={fadeOut}
                      onChange={(e) => setFadeOut(Number(e.target.value))}
                      disabled={busy}
                      className="panel-input-narrow"
                    />
                    Fade out (seconds)
                  </label>
                </>
              )}
            </div>
            <div
              className={`option-list ${busy ? "option-list-disabled" : ""}`}
              aria-disabled={busy}
            >
              <div className="option-list-header">Format</div>
              <div
                className="option-list-options"
                role="listbox"
                aria-label="Format"
                aria-activedescendant={
                  outputFormat ? `format-option-${outputFormat}` : undefined
                }
                tabIndex={0}
              >
                {VIDEO_OUTPUT_FORMATS.map((f) => {
                  const isSelected = outputFormat === f.id;
                  return (
                    <div
                      key={f.id}
                      id={`format-option-${f.id}`}
                      className={`option-list-option ${isSelected ? "selected" : ""}`}
                      role="option"
                      aria-selected={isSelected}
                      tabIndex={isSelected ? 0 : -1}
                      onClick={() =>
                        !busy && handleOutputFormatChange(f.id)
                      }
                      onKeyDown={(e) => {
                        if (busy) return;
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleOutputFormatChange(f.id);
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
            <label className="panel-quality-wrap">
              <span className="panel-quality-row">
                <span>Quality (0–100)</span>
                <span>{quality}</span>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={quality}
                onChange={(e) => setQuality(Number(e.target.value))}
                disabled={busy}
              />
            </label>
            <div className="panel-output-folder">
              <div className="panel-output-folder-header">
                <span className="panel-output-folder-label">OUTPUT FILE</span>
                <button
                  type="button"
                  onClick={pickOutput}
                  disabled={busy}
                  className="panel-output-folder-button"
                >
                  Change output
                </button>
              </div>
              <span className="panel-output-folder-value">
                {outputPath ? basename(outputPath) : "—"}
              </span>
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
