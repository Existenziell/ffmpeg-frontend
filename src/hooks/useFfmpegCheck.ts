import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { FfmpegCheck } from "@/types";

/** One-time FFmpeg/ffprobe availability check on mount. */
export function useFfmpegCheck() {
	const [ffmpegCheck, setFfmpegCheck] = useState<FfmpegCheck | null>(null);
	const [checkError, setCheckError] = useState<string | null>(null);

	useEffect(() => {
		invoke<FfmpegCheck>("check_ffmpeg")
			.then(setFfmpegCheck)
			.catch((e) => setCheckError(String(e)));
	}, []);

	return { ffmpegCheck, checkError };
}
