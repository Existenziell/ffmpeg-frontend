/** Result of the FFmpeg/exiftool availability check. */
export interface FfmpegCheck {
	ffmpeg_available: boolean;
	ffprobe_available: boolean;
	ffmpeg_version: string | null;
	ffprobe_version: string | null;
	exiftool_available: boolean;
	ffmpeg_path?: string | null;
	ffprobe_path?: string | null;
	exiftool_path?: string | null;
	ffmpeg_error?: string | null;
	ffprobe_error?: string | null;
	exiftool_error?: string | null;
}

export type TabId = "images" | "video" | "svg" | "metadata";

/** Theme identifier. */
export type Theme = "light" | "dark";

/** Value provided by ThemeContext. */
export interface ThemeContextValue {
	theme: Theme;
	toggleTheme: () => void;
}

export interface AboutProps {
	open: boolean;
	onClose: () => void;
}

export interface HeaderProps {
	appBusy: boolean;
	onAboutClick: () => void;
}

export interface NavProps {
	activeTab: TabId;
	appBusy: boolean;
	onTabChange: (id: TabId) => void;
}

export interface InfoPanelProps {
	activeTab: TabId;
	focusedImagePath: string | null;
	focusedImageExif: Record<string, string> | null;
	previewDimensions: Record<string, { width: number; height: number } | null>;
	selectedFiles: string[];
	videoFileSize: number | null;
	videoDuration: number | null;
	videoFormat: string | null;
}

export interface MetadataPanelProps {
	droppedPaths?: string[] | null;
	onDropConsumed?: () => void;
	onBusyChange?: (busy: boolean) => void;
}

export interface VideoPanelProps {
	isActive?: boolean;
	onSelectionChange?: (files: string[], defaultOutputDir: string | null) => void;
	droppedPaths?: string[] | null;
	onDropConsumed?: () => void;
	onBusyChange?: (busy: boolean) => void;
}

export interface SvgPanelProps {
	isActive?: boolean;
	droppedPaths?: string[] | null;
	onDropConsumed?: () => void;
	onBusyChange?: (busy: boolean) => void;
}

export interface ImagesPanelProps {
	isActive?: boolean;
	onSelectionChange?: (
		files: string[],
		defaultOutputDir: string | null,
	) => void;
	exiftoolAvailable?: boolean;
	droppedPaths?: string[] | null;
	onDropConsumed?: () => void;
	onBusyChange?: (busy: boolean) => void;
	focusedPath?: string | null;
	onFocusImage?: (path: string | null) => void;
}

export interface IconProps {
	className?: string;
	size?: number;
	"aria-hidden"?: boolean;
}
