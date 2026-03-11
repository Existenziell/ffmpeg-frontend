import { useMemo, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import { basename } from "../utils";

const GPS_KEYS = new Set([
  "GPSLatitude", "GPSLongitude", "GPSAltitude",
  "GPSLatitudeRef", "GPSLongitudeRef",
]);

/** Decimal places for lat/long when saving. 8 ≈ 1.1 mm; avoids float precision issues. */
const GPS_DECIMAL_PLACES = 8;

/** Normalize a decimal coordinate string to GPS_DECIMAL_PLACES (string-based, no float). */
function normalizeGpsDecimal(value: string): string {
  const trimmed = value.trim();
  const dot = trimmed.indexOf(".");
  if (dot === -1) return trimmed;
  const intPart = trimmed.slice(0, dot);
  const decPart = trimmed.slice(dot + 1).replace(/\D/g, "").slice(0, GPS_DECIMAL_PLACES);
  return decPart.length === 0 ? intPart : `${intPart}.${decPart}`;
}

const EDITABLE_KEYS: readonly string[] = [
  "DateTimeOriginal",
  "CreateDate",
  "ModifyDate",
  "ImageDescription",
  "Description",
  "Title",
  "Caption-Abstract",
  "Artist",
  "Copyright",
  "Creator",
  "Comment",
  "UserComment",
  "Keywords",
  "Subject",
  "Rating",
];

function parseDmsToDecimal(dms: string): number | null {
  const trimmed = dms.trim();
  const num = Number(trimmed);
  if (!isNaN(num) && trimmed !== "") return num;
  const m = trimmed.match(/^(\d+)\s*deg\s*(\d+)['']\s*([\d.]+)/);
  if (m) return parseInt(m[1]) + parseInt(m[2]) / 60 + parseFloat(m[3]) / 3600;
  return null;
}

function decimalToDms(decimal: number, isLatitude: boolean): string {
  const abs = Math.abs(decimal);
  const d = Math.floor(abs);
  const m = Math.floor((abs - d) * 60);
  const s = ((abs - d - m / 60) * 3600);
  const ref = isLatitude
    ? (decimal >= 0 ? "N" : "S")
    : (decimal >= 0 ? "E" : "W");
  return `${d} deg ${m}' ${s.toFixed(2)}" ${ref}`;
}

function isNegativeRef(ref: string): boolean {
  const r = ref.trim().toLowerCase();
  return r === "s" || r === "south" || r === "w" || r === "west";
}

function formatDmsFromMeta(latOrLon: string, ref: string): string {
  const trimmed = (latOrLon || "").trim();
  if (!trimmed) return "";
  const num = Number(trimmed);
  if (!isNaN(num)) {
    const isLat = /^(n|s|north|south)$/i.test(ref.trim());
    return decimalToDms(parseFloat(trimmed), isLat);
  }
  const refTrim = (ref || "").trim();
  const refLetter = refTrim ? refTrim.charAt(0).toUpperCase() : "";
  return refLetter ? `${trimmed} ${refLetter}` : trimmed;
}

function parseAltitude(alt: string): { num: string; suffix: string } {
  const m = alt.match(/^([\d.]+)\s+(.*)/);
  if (m) return { num: m[1], suffix: m[2] };
  return { num: alt, suffix: "m above sea level" };
}

function initGpsFromMetadata(meta: Record<string, string>) {
  let latDecimal = "";
  let lonDecimal = "";
  let latDms = "";
  let lonDms = "";
  if ("GPSLatitude" in meta && "GPSLongitude" in meta) {
    const lat = parseDmsToDecimal(meta["GPSLatitude"]);
    const lon = parseDmsToDecimal(meta["GPSLongitude"]);
    if (lat !== null && lon !== null) {
      const signedLat = isNegativeRef(meta["GPSLatitudeRef"] || "") ? -lat : lat;
      const signedLon = isNegativeRef(meta["GPSLongitudeRef"] || "") ? -lon : lon;
      latDecimal = normalizeGpsDecimal(String(signedLat));
      lonDecimal = normalizeGpsDecimal(String(signedLon));
      latDms = formatDmsFromMeta(meta["GPSLatitude"], meta["GPSLatitudeRef"] || "N");
      lonDms = formatDmsFromMeta(meta["GPSLongitude"], meta["GPSLongitudeRef"] || "E");
    }
  }

  let altNum = "";
  let altSuffix = "m above sea level";
  if ("GPSAltitude" in meta) {
    const parsed = parseAltitude(meta["GPSAltitude"]);
    altNum = parsed.num;
    altSuffix = parsed.suffix;
  }

  return { latDecimal, lonDecimal, latDms, lonDms, altNum, altSuffix };
}

export function MetadataPanel() {
  const [path, setPath] = useState<string | null>(null);
  const [metadata, setMetadata] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [gpsLat, setGpsLat] = useState("");
  const [gpsLon, setGpsLon] = useState("");
  const [gpsLatDms, setGpsLatDms] = useState("");
  const [gpsLonDms, setGpsLonDms] = useState("");
  const [gpsAltNum, setGpsAltNum] = useState("");
  const [gpsAltSuffix, setGpsAltSuffix] = useState("m above sea level");
  const gpsLatRef = useRef("");
  const gpsLonRef = useRef("");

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
    setGpsLat("");
    setGpsLon("");
    setGpsLatDms("");
    setGpsLonDms("");
    setGpsAltNum("");
    setGpsAltSuffix("m above sea level");
    gpsLatRef.current = "";
    gpsLonRef.current = "";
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
        const gps = initGpsFromMetadata(entries);
        setGpsLat(gps.latDecimal);
        setGpsLon(gps.lonDecimal);
        setGpsLatDms(gps.latDms);
        setGpsLonDms(gps.lonDms);
        setGpsAltNum(gps.altNum);
        setGpsAltSuffix(gps.altSuffix);
        gpsLatRef.current = gps.latDecimal;
        gpsLonRef.current = gps.lonDecimal;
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

  const hasGpsCoords = "GPSLatitude" in metadata && "GPSLongitude" in metadata;
  const hasGpsAlt = "GPSAltitude" in metadata;
  const hasGps = hasGpsCoords || hasGpsAlt;

  const { editableKeys, readonlyKeys } = useMemo(() => {
    const allKeys = Object.keys(metadata);
    const editable = EDITABLE_KEYS.filter((k) => k in metadata);
    const editablePresent = new Set(editable);
    const readonly = allKeys.filter((k) => !editablePresent.has(k) && !GPS_KEYS.has(k));
    return { editableKeys: editable, readonlyKeys: readonly };
  }, [metadata]);

  const hasEditable = hasGps || editableKeys.length > 0;

  const saveMetadata = async () => {
    if (!path) return;
    setSaveMessage(null);
    setError(null);
    try {
      const tags: Record<string, string> = {};
      for (const k of editableKeys) {
        tags[k] = metadata[k];
      }
      if (gpsLatRef.current.trim() || gpsLonRef.current.trim()) {
        const latStr = gpsLatRef.current.trim();
        const lonStr = gpsLonRef.current.trim();
        const latNum = parseFloat(latStr);
        const lonNum = parseFloat(lonStr);
        if (latStr !== "" && !Number.isNaN(latNum)) {
          if (latNum < -90 || latNum > 90) {
            setError("Latitude must be between -90 and 90.");
            return;
          }
          const absLatStr = latStr.replace(/^\s*-\s*/, "").trim() || latStr;
          tags["GPSLatitude"] = normalizeGpsDecimal(absLatStr);
          tags["GPSLatitudeRef"] = latNum >= 0 ? "N" : "S";
        }
        if (lonStr !== "" && !Number.isNaN(lonNum)) {
          if (lonNum < -180 || lonNum > 180) {
            setError("Longitude must be between -180 and 180.");
            return;
          }
          const absLonStr = lonStr.replace(/^\s*-\s*/, "").trim() || lonStr;
          tags["GPSLongitude"] = normalizeGpsDecimal(absLonStr);
          tags["GPSLongitudeRef"] = lonNum >= 0 ? "E" : "W";
        }
      }
      if (gpsAltNum.trim()) {
        tags["GPSAltitude"] = gpsAltNum;
      }
      await invoke("write_metadata", { path, tags });
      setSaveMessage("Metadata saved.");
    } catch (e) {
      setError(String(e));
    }
  };

  const hasMetadata = Object.keys(metadata).length > 0;

  return (
    <div className="panel">
      <div className="panel-actions">
        <button type="button" onClick={pickFile} disabled={loading}>
          {loading ? "Loading…" : "Select file"}
        </button>
      </div>
      {path && (
        <p className="panel-files">{basename(path)}</p>
      )}
      {error && (
        <p className="error" style={{ marginTop: 8 }}>{error}</p>
      )}
      {saveMessage && (
        <p className="metadata-save-ok" style={{ marginTop: 8 }}>{saveMessage}</p>
      )}
      {hasMetadata && (
        <>
          {hasEditable && (
            <>
              <div className="panel-actions">
                <button type="button" className="primary" onClick={saveMetadata}>
                  Save metadata
                </button>
              </div>
              <div className="metadata-editor">
                {hasGpsCoords && (
                  <>
                    <label className="metadata-editor-row">
                      <span className="metadata-editor-key">GPS Latitude</span>
                      <div className="metadata-gps-field">
                        <input
                          type="text"
                          value={gpsLat}
                          onChange={(e) => {
                            const v = e.target.value;
                            gpsLatRef.current = v;
                            setGpsLat(v);
                            setSaveMessage(null);
                            const n = parseFloat(v);
                            setGpsLatDms(!isNaN(n) && v.trim() !== "" ? decimalToDms(n, true) : "");
                          }}
                          placeholder="e.g. 25.958045"
                          className="metadata-editor-value"
                        />
                        {gpsLatDms && (
                          <span className="metadata-dms-display">{gpsLatDms}</span>
                        )}
                      </div>
                    </label>
                    <label className="metadata-editor-row">
                      <span className="metadata-editor-key">GPS Longitude</span>
                      <div className="metadata-gps-field">
                        <input
                          type="text"
                          value={gpsLon}
                          onChange={(e) => {
                            const v = e.target.value;
                            gpsLonRef.current = v;
                            setGpsLon(v);
                            setSaveMessage(null);
                            const n = parseFloat(v);
                            setGpsLonDms(!isNaN(n) && v.trim() !== "" ? decimalToDms(n, false) : "");
                          }}
                          placeholder="e.g. 3.228033"
                          className="metadata-editor-value"
                        />
                        {gpsLonDms && (
                          <span className="metadata-dms-display">{gpsLonDms}</span>
                        )}
                      </div>
                    </label>
                  </>
                )}
                {hasGpsAlt && (
                  <label className="metadata-editor-row">
                    <span className="metadata-editor-key">GPS Altitude</span>
                    <span className="metadata-altitude-field">
                      <input
                        type="number"
                        value={gpsAltNum}
                        onChange={(e) => { setGpsAltNum(e.target.value); setSaveMessage(null); }}
                        className="metadata-editor-value"
                        step="any"
                      />
                      <span className="metadata-altitude-suffix">{gpsAltSuffix}</span>
                    </span>
                  </label>
                )}
                {editableKeys.map((key) => (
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
          {readonlyKeys.length > 0 && (
            <>
              <h3 className="metadata-section-heading">All metadata</h3>
              <div className="metadata-readonly">
                {readonlyKeys.map((key) => (
                  <div key={key} className="metadata-editor-row">
                    <span className="metadata-editor-key">{key}</span>
                    <span className="metadata-readonly-value">{metadata[key]}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
