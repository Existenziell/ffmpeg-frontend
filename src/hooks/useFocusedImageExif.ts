import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";

/**
 * Load EXIF for the focused image path; cache and cleanup on path change.
 */
export function useFocusedImageExif(focusedImagePath: string | null) {
	const [focusedImageExif, setFocusedImageExif] = useState<Record<
		string,
		string
	> | null>(null);
	const exifCacheRef = useRef<Record<string, Record<string, string>>>({});

	useEffect(() => {
		if (focusedImagePath === null) {
			setFocusedImageExif(null);
			return;
		}
		const cached = exifCacheRef.current[focusedImagePath];
		if (cached !== undefined) {
			setFocusedImageExif(cached);
			return;
		}
		let cancelled = false;
		invoke<string>("get_metadata_exif", { path: focusedImagePath })
			.then((raw) => {
				if (cancelled) return;
				try {
					const arr = JSON.parse(raw) as Record<string, unknown>[];
					const obj = arr[0];
					if (obj && typeof obj === "object") {
						const entries: Record<string, string> = {};
						for (const [k, v] of Object.entries(obj)) {
							entries[k] = v != null ? String(v) : "";
						}
						exifCacheRef.current[focusedImagePath] = entries;
						setFocusedImageExif(entries);
					} else {
						setFocusedImageExif(null);
					}
				} catch {
					setFocusedImageExif(null);
				}
			})
			.catch(() => {
				if (!cancelled) setFocusedImageExif(null);
			});
		return () => {
			cancelled = true;
		};
	}, [focusedImagePath]);

	return focusedImageExif;
}
