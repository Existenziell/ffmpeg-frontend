import { IMAGE_EXTENSIONS, VIDEO_EXTENSIONS } from "@/constants";

export { IMAGE_EXTENSIONS, VIDEO_EXTENSIONS } from "@/constants";

/** Parse DMS string or decimal to decimal degrees. */
export function parseDmsToDecimal(dms: string): number | null {
  const trimmed = dms.trim();
  const num = Number(trimmed);
  if (!Number.isNaN(num) && trimmed !== "") return num;
  const m = trimmed.match(/^(\d+)\s*deg\s*(\d+)['']\s*([\d.]+)/);
  if (m)
    return (
      parseInt(m[1], 10) + parseInt(m[2], 10) / 60 + parseFloat(m[3]) / 3600
    );
  return null;
}

/** Format decimal degrees as DMS with direction (e.g. 48 deg 53' 20.00" N). Uses 4 decimals in seconds to align with 8-decimal precision. */
export function decimalToDms(decimal: number, isLatitude: boolean): string {
  const abs = Math.abs(decimal);
  const d = Math.floor(abs);
  const m = Math.floor((abs - d) * 60);
  const s = (abs - d - m / 60) * 3600;
  const ref = isLatitude
    ? decimal >= 0
      ? "N"
      : "S"
    : decimal >= 0
      ? "E"
      : "W";
  return `${d} deg ${m}' ${s.toFixed(4)}" ${ref}`;
}

export function isNegativeRef(ref: string): boolean {
  const r = ref.trim().toLowerCase();
  return r === "s" || r === "south" || r === "w" || r === "west";
}

const EXIF_DATE_REGEX = /^(\d{4}):(\d{2}):(\d{2})\s+(\d{2}):(\d{2}):(\d{2})$/;

/**
 * Validate EXIF date/time string (YYYY:MM:DD HH:MM:SS).
 * Returns an error message if invalid, or null if valid or empty.
 */
export function validateExifDateTime(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const m = trimmed.match(EXIF_DATE_REGEX);
  if (!m) return "Invalid date/time: expected YYYY:MM:DD HH:MM:SS";
  const [, yStr, moStr, dStr, hStr, minStr, sStr] = m;
  const year = parseInt(yStr!, 10);
  const month = parseInt(moStr!, 10);
  const day = parseInt(dStr!, 10);
  const hour = parseInt(hStr!, 10);
  const minute = parseInt(minStr!, 10);
  const second = parseInt(sStr!, 10);
  if (month < 1 || month > 12) return "Invalid date/time: month must be 01–12";
  const daysInMonth = new Date(year, month, 0).getDate();
  if (day < 1 || day > daysInMonth) return "Invalid date/time: day is not valid for that month";
  if (hour < 0 || hour > 23) return "Invalid date/time: hour must be 00–23";
  if (minute < 0 || minute > 59) return "Invalid date/time: minute must be 00–59";
  if (second < 0 || second > 59) return "Invalid date/time: second must be 00–59";
  return null;
}

function pathExtension(path: string): string {
  const base = path.replace(/^.*\//, "");
  const dot = base.lastIndexOf(".");
  return dot < 0 ? "" : base.slice(dot + 1).toLowerCase();
}

export function splitPathsByType(paths: string[]): {
  imagePaths: string[];
  videoPaths: string[];
} {
  const imagePaths: string[] = [];
  const videoPaths: string[] = [];
  const imageSet = new Set<string>(IMAGE_EXTENSIONS);
  const videoSet = new Set<string>(VIDEO_EXTENSIONS);
  for (const p of paths) {
    const ext = pathExtension(p);
    if (imageSet.has(ext)) imagePaths.push(p);
    else if (videoSet.has(ext)) videoPaths.push(p);
  }
  return { imagePaths, videoPaths };
}

export function dirname(path: string): string {
  return path.replace(/\/[^/]+$/, "");
}

export function basename(path: string): string {
  return path.replace(/^.*\//, "");
}

export function stem(path: string): string {
  return basename(path).replace(/\.[^/.]+$/, "");
}

export function getOutputPath(
  inputPath: string,
  outputDir: string | null,
  format: string,
): string {
  const dir = outputDir || dirname(inputPath);
  return `${dir}/${stem(inputPath)}.${format}`;
}

/** Format one GPS coordinate for info panel: "decimal (DMS ref)". */
export function formatGpsLine(
  exif: Record<string, string>,
  key: "GPSLatitude" | "GPSLongitude",
  refKey: "GPSLatitudeRef" | "GPSLongitudeRef",
  isLat: boolean,
): string | null {
  const raw = exif[key]?.trim();
  const ref = exif[refKey]?.trim() || (isLat ? "N" : "E");
  if (!raw) return null;
  const dec = parseDmsToDecimal(raw);
  if (dec === null) return null;
  const signed = isNegativeRef(ref) ? -dec : dec;
  const dms = decimalToDms(signed, isLat);
  return `${signed.toFixed(3)} (${dms})`;
}

/** Format altitude line for info panel using EXIF GPSAltitude/GPSAltitudeRef. */
export function formatAltitude(exif: Record<string, string>): string | null {
  const raw = exif["GPSAltitude"]?.trim();
  if (!raw) return null;
  const num = Number(raw);
  const ref = exif["GPSAltitudeRef"]?.trim();
  let suffix = "m";
  if (ref === "1" || /^below/i.test(ref ?? "")) {
    suffix += " below sea level";
  } else if (ref === "0" || /^above/i.test(ref ?? "")) {
    suffix += " above sea level";
  }
  if (!Number.isNaN(num)) {
    return `${num.toFixed(1)} ${suffix}`;
  }
  return `${raw} ${suffix}`;
}

/** Human-readable file size in bytes. */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
}
