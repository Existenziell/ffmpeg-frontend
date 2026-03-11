import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";

export function MetadataPanel() {
  const [path, setPath] = useState<string | null>(null);
  const [metadata, setMetadata] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const pickFile = async () => {
    const selected = await open({
      multiple: false,
      directory: false,
      filters: [
        {
          name: "Media",
          extensions: [
            "mp4", "mov", "mkv", "webm", "avi",
            "jpg", "jpeg", "png", "webp", "gif", "avif", "heic", "heif",
            "mp3", "wav", "flac", "m4a",
          ],
        },
      ],
    });
    if (!selected || typeof selected !== "string") return;
    setPath(selected);
    setMetadata({});
    setError(null);
    setSaveMessage(null);
    setLoading(true);
    try {
      const result = await invoke<string>("get_metadata_exif", { path: selected });
      const arr = JSON.parse(result) as Record<string, unknown>[];
      const obj = arr[0];
      if (obj && typeof obj === "object") {
        const entries: Record<string, string> = {};
        for (const [k, v] of Object.entries(obj)) {
          entries[k] = v != null ? String(v) : "";
        }
        setMetadata(entries);
      }
    } catch (e) {
      setError(String(e));
    }
    setLoading(false);
  };

  const updateField = (key: string, value: string) => {
    setMetadata((prev) => ({ ...prev, [key]: value }));
    setSaveMessage(null);
  };

  const saveMetadata = async () => {
    if (!path) return;
    setSaveMessage(null);
    setError(null);
    try {
      await invoke("write_metadata", { path, tags: metadata });
      setSaveMessage("Metadata saved.");
    } catch (e) {
      setError(String(e));
    }
  };

  const keys = Object.keys(metadata);

  return (
    <div className="panel">
      <div className="panel-actions">
        <button type="button" onClick={pickFile} disabled={loading}>
          {loading ? "Loading…" : "Select file"}
        </button>
      </div>
      {path && (
        <p className="panel-files">{path.replace(/^.*\//, "")}</p>
      )}
      {error && (
        <p className="error" style={{ marginTop: 8 }}>{error}</p>
      )}
      {saveMessage && (
        <p className="metadata-save-ok" style={{ marginTop: 8 }}>{saveMessage}</p>
      )}
      {keys.length > 0 && (
        <>
          <div className="panel-actions">
            <button type="button" className="primary" onClick={saveMetadata}>
              Save metadata
            </button>
          </div>
          <div className="metadata-editor">
            {keys.map((key) => (
              <label key={key} className="metadata-editor-row">
                <span className="metadata-editor-key">{key}</span>
                <input
                  type="text"
                  value={metadata[key]}
                  onChange={(e) => updateField(key, e.target.value)}
                  className="metadata-editor-value"
                />
              </label>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
