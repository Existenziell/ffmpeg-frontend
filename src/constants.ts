export const MAX_PREVIEW_IMAGES = 12;

import type { TabId } from "@/types";

export const THEME_STORAGE_KEY = "theme";

export type { TabId };

export const TABS: { id: TabId; label: string }[] = [
	{ id: "images", label: "Images" },
	{ id: "video", label: "Video" },
	{ id: "svg", label: "SVG" },
	{ id: "metadata", label: "Metadata" },
];

export const EXIF_ORIENTATION_LABELS: Record<string, string> = {
	1: "Horizontal (normal)",
	2: "Mirror horizontal",
	3: "Rotate 180",
	4: "Mirror vertical",
	5: "Mirror horizontal + Rotate 270 CW",
	6: "Rotate 90 CW",
	7: "Mirror horizontal + Rotate 90 CW",
	8: "Rotate 270 CW",
};

export const IMAGE_EXTENSIONS = [
	"png",
	"jpg",
	"jpeg",
	"webp",
	"avif",
	"gif",
	"heic",
	"heif",
] as const;

export const VIDEO_EXTENSIONS = ["mp4", "mov", "mkv", "webm", "avi"] as const;

export const VIDEO_OUTPUT_FORMATS: {
	id: string;
	label: string;
	ext: string;
}[] = [
	{ id: "mp4", label: "MP4 (H.264/AAC)", ext: "mp4" },
	{ id: "webm", label: "WebM (VP9/Opus)", ext: "webm" },
	{ id: "mkv", label: "MKV", ext: "mkv" },
	{ id: "mov", label: "MOV", ext: "mov" },
];
