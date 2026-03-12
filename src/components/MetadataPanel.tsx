import { useEffect, useMemo, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import type { MetadataPanelProps } from "@/types";
import { basename } from "@/utils";
import { decimalToDms, isNegativeRef, parseDmsToDecimal, validateExifDateTime } from "@/utils";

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

/** One optional minus, digits, optional decimal part. Rejects multiple minus or invalid format. */
const GPS_DECIMAL_REGEX = /^-?\d*\.?\d+$/;

const GPS_ALTITUDE_MIN_M = -1000;
const GPS_ALTITUDE_MAX_M = 10000;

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

/** Section definitions for grouping readonly EXIF: title and key prefixes or exact keys. Order matters: first match wins. */
const METADATA_SECTIONS: { title: string; prefixes: string[]; keys?: string[] }[] = [
  {
    title: "Camera & lens",
    prefixes: ["Lens", "FocalLength", "Exposure", "FNumber", "Aperture", "ISO", "Flash"],
    keys: ["Make", "Model", "ExposureProgram", "ExposureCompensation", "ExposureMode", "MeteringMode"],
  },
  {
    title: "Date & time",
    prefixes: ["Date", "Time", "Create", "Modify"],
    keys: [
      "DateTimeOriginal", "CreateDate", "ModifyDate", "DateTime", "ProfileDateTime",
      "FileAccessDate", "FileInodeChangeDate", "FileModifyDate",
    ],
  },
  {
    title: "Dimensions & file",
    prefixes: ["ImageWidth", "ImageHeight", "ImageSize", "File", "BitDepth", "ColorSpace", "Compression"],
    keys: ["ImageWidth", "ImageHeight", "ImageSize", "FileType", "FileTypeExtension", "MIMEType", "BitDepth", "ColorSpace", "Compression"],
  },
  {
    title: "Location (GPS)",
    prefixes: ["GPS"],
    keys: [],
  },
  {
    title: "Software & encoding",
    prefixes: ["Encoding", "Software", "HostComputer"],
    keys: ["Software", "HostComputer"],
  },
  {
    title: "Resolution & orientation",
    prefixes: ["Resolution", "Orientation"],
    keys: ["XResolution", "YResolution", "ResolutionUnit", "Orientation"],
  },
  {
    title: "Device & serial",
    prefixes: ["Serial", "Internal"],
    keys: ["InternalSerialNumber", "LensSerialNumber"],
  },
  {
    title: "Color & profile",
    prefixes: ["Profile", "Color", "WhiteBalance", "ColorSpace"],
    keys: ["ProfileName", "ColorComponents", "ColorPrimaries", "TransferCharacteristics"],
  },
  {
    title: "Other",
    prefixes: [],
    keys: [],
  },
];

function sectionForKey(key: string): number {
  for (let i = 0; i < METADATA_SECTIONS.length; i++) {
    const s = METADATA_SECTIONS[i];
    if (s.keys?.includes(key)) return i;
    if (s.prefixes.some((p) => key.startsWith(p) || key === p)) return i;
  }
  return METADATA_SECTIONS.length - 1; // Other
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
    const latStr = (meta["GPSLatitude"] || "").trim();
    const lonStr = (meta["GPSLongitude"] || "").trim();
    const latRef = meta["GPSLatitudeRef"] || "N";
    const lonRef = meta["GPSLongitudeRef"] || "E";
    const latIsDecimal = !latStr.includes("deg") && latStr !== "" && !Number.isNaN(Number(latStr));
    const lonIsDecimal = !lonStr.includes("deg") && lonStr !== "" && !Number.isNaN(Number(lonStr));
    if (latIsDecimal && lonIsDecimal) {
      const latNum = parseFloat(latStr);
      const lonNum = parseFloat(lonStr);
      const signedLat = isNegativeRef(latRef) ? -Math.abs(latNum) : Math.abs(latNum);
      const signedLon = isNegativeRef(lonRef) ? -Math.abs(lonNum) : Math.abs(lonNum);
      latDecimal =
        signedLat < 0
          ? "-" + normalizeGpsDecimal(String(Math.abs(signedLat)))
          : normalizeGpsDecimal(String(signedLat));
      lonDecimal =
        signedLon < 0
          ? "-" + normalizeGpsDecimal(String(Math.abs(signedLon)))
          : normalizeGpsDecimal(String(signedLon));
      latDms = decimalToDms(signedLat, true);
      lonDms = decimalToDms(signedLon, false);
    } else {
      const lat = parseDmsToDecimal(meta["GPSLatitude"]);
      const lon = parseDmsToDecimal(meta["GPSLongitude"]);
      if (lat !== null && lon !== null) {
        const signedLat = isNegativeRef(latRef) ? -lat : lat;
        const signedLon = isNegativeRef(lonRef) ? -lon : lon;
        latDecimal = normalizeGpsDecimal(String(signedLat));
        lonDecimal = normalizeGpsDecimal(String(signedLon));
        latDms = formatDmsFromMeta(meta["GPSLatitude"], latRef);
        lonDms = formatDmsFromMeta(meta["GPSLongitude"], lonRef);
      }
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

export function MetadataPanel({ droppedPaths, onDropConsumed, onBusyChange }: MetadataPanelProps) {
  const [path, setPath] = useState<string | null>(null);
  const [metadata, setMetadata] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const saveMessageTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const [gpsLat, setGpsLat] = useState("");
  const [gpsLon, setGpsLon] = useState("");
  const [gpsLatDms, setGpsLatDms] = useState("");
  const [gpsLonDms, setGpsLonDms] = useState("");
  const [gpsAltNum, setGpsAltNum] = useState("");
  const [gpsAltSuffix, setGpsAltSuffix] = useState("m above sea level");
  const gpsLatRef = useRef("");
  const gpsLonRef = useRef("");

  const [originalMetadata, setOriginalMetadata] = useState<Record<string, string>>({});
  const [originalGps, setOriginalGps] = useState<{ lat: string; lon: string; alt: string }>({ lat: "", lon: "", alt: "" });

  useEffect(() => {
    if (!droppedPaths?.length) return;
    const selected = droppedPaths[0];
    setPath(selected);
    setMetadata({});
    setOriginalMetadata({});
    setOriginalGps({ lat: "", lon: "", alt: "" });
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
    onDropConsumed?.();
    setLoading(true);
    invoke<string>("get_metadata_exif", { path: selected })
      .then((raw) => {
        const arr = JSON.parse(raw) as Record<string, unknown>[];
        const obj = arr[0];
        if (obj && typeof obj === "object") {
          const entries: Record<string, string> = {};
          for (const [k, v] of Object.entries(obj)) {
            if (
              (k === "GPSLatitude" || k === "GPSLongitude") &&
              typeof v === "number" &&
              !Number.isNaN(v)
            ) {
              entries[k] = (v as number).toFixed(8);
            } else {
              entries[k] = v != null ? String(v) : "";
            }
          }
          setMetadata(entries);
          setOriginalMetadata({ ...entries });
          const gps = initGpsFromMetadata(entries);
          setGpsLat(gps.latDecimal);
          setGpsLon(gps.lonDecimal);
          setGpsLatDms(gps.latDms);
          setGpsLonDms(gps.lonDms);
          setGpsAltNum(gps.altNum);
          setGpsAltSuffix(gps.altSuffix);
          setOriginalGps({ lat: gps.latDecimal, lon: gps.lonDecimal, alt: gps.altNum });
          gpsLatRef.current = gps.latDecimal;
          gpsLonRef.current = gps.lonDecimal;
        }
      })
      .catch((e) => setError(String(e)))
      .finally(() => setTimeout(() => setLoading(false), 400));
  }, [droppedPaths, onDropConsumed]);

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
    setOriginalMetadata({});
    setOriginalGps({ lat: "", lon: "", alt: "" });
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
          if (
            (k === "GPSLatitude" || k === "GPSLongitude") &&
            typeof v === "number" &&
            !Number.isNaN(v)
          ) {
            entries[k] = (v as number).toFixed(8);
          } else {
            entries[k] = v != null ? String(v) : "";
          }
        }
        setMetadata(entries);
        setOriginalMetadata({ ...entries });
        const gps = initGpsFromMetadata(entries);
        setGpsLat(gps.latDecimal);
        setGpsLon(gps.lonDecimal);
        setGpsLatDms(gps.latDms);
        setGpsLonDms(gps.lonDms);
        setGpsAltNum(gps.altNum);
        setGpsAltSuffix(gps.altSuffix);
        setOriginalGps({ lat: gps.latDecimal, lon: gps.lonDecimal, alt: gps.altNum });
        gpsLatRef.current = gps.latDecimal;
        gpsLonRef.current = gps.lonDecimal;
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setTimeout(() => setLoading(false), 400);
    }
  };

  const updateField = (key: string, value: string) => {
    setMetadata((prev) => ({ ...prev, [key]: value }));
    setSaveMessage(null);
  };

  const { editableKeys, readonlyKeysBySection } = useMemo(() => {
    const allKeys = Object.keys(metadata);
    const editable = EDITABLE_KEYS.filter((k) => k in metadata);
    const editablePresent = new Set(editable);
    const readonly = allKeys.filter((k) => !editablePresent.has(k) && !GPS_KEYS.has(k));
    // Group readonly keys into sections and sort alphabetically within each section
    const bySection: { title: string; keys: string[] }[] = METADATA_SECTIONS.map((s) => ({ title: s.title, keys: [] }));
    for (const key of readonly) {
      const idx = sectionForKey(key);
      bySection[idx].keys.push(key);
    }
    for (const group of bySection) {
      group.keys.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
    }
    return { editableKeys: editable, readonlyKeysBySection: bySection.filter((g) => g.keys.length > 0) };
  }, [metadata]);

  const hasMetadataChanges = useMemo(() => {
    if (editableKeys.length === 0 && !gpsLat && !gpsLon && !gpsAltNum) return false;
    for (const key of editableKeys) {
      if ((metadata[key] ?? "") !== (originalMetadata[key] ?? "")) return true;
    }
    if (gpsLat !== originalGps.lat || gpsLon !== originalGps.lon || gpsAltNum !== originalGps.alt) return true;
    return false;
  }, [metadata, originalMetadata, originalGps, editableKeys, gpsLat, gpsLon, gpsAltNum]);

  const hasEditable = Object.keys(metadata).length > 0;

  const DATE_TIME_KEYS = ["DateTimeOriginal", "CreateDate", "ModifyDate"] as const;

  const saveMetadata = async () => {
    if (!path) return;
    setSaveMessage(null);
    setError(null);
    try {
      for (const key of DATE_TIME_KEYS) {
        if (key in metadata) {
          const err = validateExifDateTime(metadata[key] ?? "");
          if (err) {
            setError(`${key}: ${err}`);
            return;
          }
        }
      }
      const tags: Record<string, string> = {};
      for (const k of editableKeys) {
        tags[k] = metadata[k];
      }
      if (gpsLatRef.current.trim() || gpsLonRef.current.trim()) {
        const latStr = gpsLatRef.current.trim();
        const lonStr = gpsLonRef.current.trim();
        if (latStr !== "" && (!GPS_DECIMAL_REGEX.test(latStr) || Number.isNaN(parseFloat(latStr)))) {
          setError("GPS Latitude must be a decimal number (e.g. 46.775 or -2.044).");
          return;
        }
        if (lonStr !== "" && (!GPS_DECIMAL_REGEX.test(lonStr) || Number.isNaN(parseFloat(lonStr)))) {
          setError("GPS Longitude must be a decimal number (e.g. 3.228 or -2.044).");
          return;
        }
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
        const altNum = parseFloat(gpsAltNum);
        if (!Number.isFinite(altNum)) {
          setError("GPS Altitude must be a number.");
          return;
        }
        if (altNum < GPS_ALTITUDE_MIN_M || altNum > GPS_ALTITUDE_MAX_M) {
          setError(`GPS Altitude must be between ${GPS_ALTITUDE_MIN_M} and ${GPS_ALTITUDE_MAX_M} m.`);
          return;
        }
        tags["GPSAltitude"] = gpsAltNum;
      }
      setSaving(true);
      await invoke("write_metadata", { path, tags });
      setOriginalMetadata({ ...metadata });
      setOriginalGps({ lat: gpsLat, lon: gpsLon, alt: gpsAltNum });
      if (saveMessageTimeoutRef.current !== undefined) {
        clearTimeout(saveMessageTimeoutRef.current);
      }
      setSaveMessage("Metadata saved.");
      saveMessageTimeoutRef.current = setTimeout(() => {
        setSaveMessage(null);
        saveMessageTimeoutRef.current = undefined;
      }, 3000);
    } catch (e) {
      setError(String(e));
    } finally {
      setTimeout(() => setSaving(false), 400);
    }
  };

  const hasMetadata = Object.keys(metadata).length > 0;
  const busy = loading || saving;

  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  useEffect(() => {
    return () => {
      if (saveMessageTimeoutRef.current !== undefined) {
        clearTimeout(saveMessageTimeoutRef.current);
      }
    };
  }, []);

  const resetToOriginal = () => {
    setMetadata({ ...originalMetadata });
    setGpsLat(originalGps.lat);
    setGpsLon(originalGps.lon);
    const latNum = parseFloat(originalGps.lat);
    const lonNum = parseFloat(originalGps.lon);
    setGpsLatDms(
      originalGps.lat.trim() !== "" && !Number.isNaN(latNum)
        ? decimalToDms(latNum, true)
        : ""
    );
    setGpsLonDms(
      originalGps.lon.trim() !== "" && !Number.isNaN(lonNum)
        ? decimalToDms(lonNum, false)
        : ""
    );
    setGpsAltNum(originalGps.alt);
    setGpsAltSuffix("m above sea level");
    gpsLatRef.current = originalGps.lat;
    gpsLonRef.current = originalGps.lon;
    setError(null);
    setSaveMessage(null);
  };

  const clearFile = () => {
    setPath(null);
    setMetadata({});
    setOriginalMetadata({});
    setOriginalGps({ lat: "", lon: "", alt: "" });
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
  };

  return (
    <div className={`panel panel-metadata ${busy ? "panel-busy" : ""}`}>
      <div className="panel-actions">
        <button type="button" onClick={pickFile} disabled={busy}>
          {loading ? "Loading…" : "Select file"}
        </button>
      </div>
      {path === null && (
        <p className="panel-select-hint">
          Select a file or drag and drop it here
        </p>
      )}
      {path && (
        <div className="video-file-row">
          <span className="video-file-row-name">{basename(path)}</span>
          <button
            type="button"
            className="video-file-row-remove"
            onClick={clearFile}
            disabled={busy}
            aria-label={`Remove ${basename(path)} from selection`}
          >
            ×
          </button>
        </div>
      )}
      {error && !hasMetadata && (
        <p className="metadata-error">{error}</p>
      )}
      {hasMetadata && (
        <>
          {hasEditable && (
            <>
              <div className="metadata-editor">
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
                      disabled={busy}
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
                      disabled={busy}
                    />
                    {gpsLonDms && (
                      <span className="metadata-dms-display">{gpsLonDms}</span>
                    )}
                  </div>
                </label>
                <label className="metadata-editor-row">
                  <span className="metadata-editor-key">GPS Altitude</span>
                  <span className="metadata-altitude-field">
                    <input
                      type="number"
                      value={gpsAltNum}
                      onChange={(e) => { setGpsAltNum(e.target.value); setSaveMessage(null); }}
                      className="metadata-editor-value"
                      step="any"
                      disabled={busy}
                    />
                    <span className="metadata-altitude-suffix">{gpsAltSuffix}</span>
                  </span>
                </label>
                {editableKeys.map((key) => (
                  <label key={key} className="metadata-editor-row">
                    <span className="metadata-editor-key">{key}</span>
                    <input
                      type="text"
                      value={metadata[key]}
                      onChange={(e) => updateField(key, e.target.value)}
                      className="metadata-editor-value"
                      disabled={busy}
                    />
                  </label>
                ))}
              </div>
              <div className="panel-actions panel-actions-metadata-save">
                {error && (
                  <p className="metadata-validation-error" role="alert">{error}</p>
                )}
                {saveMessage && (
                  <p className="metadata-save-ok">{saveMessage}</p>
                )}
                <div className="metadata-save-row">
                  <button
                    type="button"
                    className="primary"
                    onClick={saveMetadata}
                    disabled={busy || !hasMetadataChanges}
                  >
                    {saving ? "Saving…" : "Save metadata"}
                  </button>
                  {hasMetadataChanges && (
                    <button
                      type="button"
                      className="ml-2"
                      onClick={resetToOriginal}
                      disabled={busy}
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
          {readonlyKeysBySection.length > 0 && (
            <>
              <h3 className="metadata-section-heading">All metadata</h3>
              {readonlyKeysBySection.map(({ title, keys }) => (
                <div key={title} className="metadata-readonly-section">
                  <h4 className="metadata-subsection-heading">{title}</h4>
                  <div className="metadata-readonly">
                    {keys.map((key) => (
                      <div key={key} className="metadata-editor-row">
                        <span className="metadata-editor-key">{key}</span>
                        <span className="metadata-readonly-value">{metadata[key]}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </>
          )}
        </>
      )}
    </div>
  );
}
