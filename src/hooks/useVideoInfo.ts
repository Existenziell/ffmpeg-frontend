import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";

/**
 * Load video duration, file size, and format when on video tab with one file; cache and cleanup.
 */
function useVideoInfoCore(
	activeTab: string,
	selectedFiles: string[],
) {
	const [videoDuration, setVideoDuration] = useState<number | null>(null);
	const [videoFileSize, setVideoFileSize] = useState<number | null>(null);
	const [videoFormat, setVideoFormat] = useState<string | null>(null);
	const videoDurationCacheRef = useRef<Record<string, number>>({});
	const videoSizeCacheRef = useRef<Record<string, number>>({});
	const videoFormatCacheRef = useRef<Record<string, string | null>>({});

	useEffect(() => {
		if (activeTab !== "video") {
			setVideoDuration(null);
			setVideoFileSize(null);
			setVideoFormat(null);
			return;
		}
		if (selectedFiles.length !== 1) {
			setVideoDuration(null);
			setVideoFileSize(null);
			setVideoFormat(null);
			return;
		}
		const path = selectedFiles[0];
		const cachedDuration = videoDurationCacheRef.current[path];
		const cachedSize = videoSizeCacheRef.current[path];
		const cachedFormat = videoFormatCacheRef.current[path];

		if (cachedDuration !== undefined) {
			setVideoDuration(cachedDuration);
		}
		if (cachedSize !== undefined) {
			setVideoFileSize(cachedSize);
		} else {
			setVideoFileSize(null);
		}
		if (cachedFormat !== undefined) {
			setVideoFormat(cachedFormat);
		} else {
			setVideoFormat(null);
		}

		let cancelled = false;

		if (cachedDuration === undefined || cachedFormat === undefined) {
			invoke<{
				duration_sec: number;
				format_name?: string | null;
			}>("get_video_info", { path })
				.then((info) => {
					if (cancelled) return;
					videoDurationCacheRef.current[path] = info.duration_sec;
					setVideoDuration(info.duration_sec);
					const fmt = info.format_name ?? null;
					videoFormatCacheRef.current[path] = fmt;
					setVideoFormat(fmt);
				})
				.catch(() => {
					if (!cancelled) {
						setVideoDuration(null);
						setVideoFormat(null);
					}
				});
		}

		if (cachedSize === undefined) {
			invoke<string>("get_metadata", { path })
				.then((raw) => {
					if (cancelled) return;
					try {
						const data = JSON.parse(raw) as {
							format?: { size?: string };
						};
						const sizeStr = data.format?.size;
						const sizeNum =
							sizeStr != null ? Number(sizeStr) : Number.NaN;
						if (!Number.isNaN(sizeNum) && sizeNum > 0) {
							videoSizeCacheRef.current[path] = sizeNum;
							setVideoFileSize(sizeNum);
						}
					} catch {
						// ignore parse errors
					}
				})
				.catch(() => {
					// ignore metadata errors
				});
		}

		return () => {
			cancelled = true;
		};
	}, [activeTab, selectedFiles]);

	return { videoDuration, videoFileSize, videoFormat };
}

export function useVideoInfo(activeTab: string, selectedFiles: string[]) {
	return useVideoInfoCore(activeTab, selectedFiles);
}
