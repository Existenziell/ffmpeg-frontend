/** Image extensions used for drag-drop and file dialogs (lowercase). */
export const IMAGE_EXTENSIONS = [
  "png",
  "jpg",
  "jpeg",
  "webp",
  "avif",
  "gif",
  "bmp",
  "heic",
  "heif",
] as const;

/** Video extensions used for drag-drop and file dialogs (lowercase). */
export const VIDEO_EXTENSIONS = ["mp4", "mov", "mkv", "webm", "avi"] as const;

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
