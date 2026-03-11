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
