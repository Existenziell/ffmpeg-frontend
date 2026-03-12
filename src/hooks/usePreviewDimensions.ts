import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { MAX_PREVIEW_IMAGES, type TabId } from "@/constants";

type DimensionsRecord = Record<string, { width: number; height: number } | null>;

function dimensionsEqual(a: DimensionsRecord, b: DimensionsRecord): boolean {
	const keysA = Object.keys(a).sort();
	const keysB = Object.keys(b).sort();
	if (keysA.length !== keysB.length) return false;
	for (let i = 0; i < keysA.length; i++) {
		if (keysA[i] !== keysB[i]) return false;
		const va = a[keysA[i]];
		const vb = b[keysA[i]];
		if (va === vb) continue;
		if (va == null || vb == null) return false;
		if (va.width !== vb.width || va.height !== vb.height) return false;
	}
	return true;
}

/**
 * Fetch image dimensions for preview list (first N + focused), with cache and cleanup.
 */
export function usePreviewDimensions(
	activeTab: TabId,
	selectedFiles: string[],
	focusedImagePath: string | null,
) {
	const [previewDimensions, setPreviewDimensions] = useState<
		Record<string, { width: number; height: number } | null>
	>({});
	const dimensionsCacheRef = useRef<
		Record<string, { width: number; height: number } | null>
	>({});

	useEffect(() => {
		if (selectedFiles.length === 0) {
			setPreviewDimensions((prev) =>
				Object.keys(prev).length === 0 ? prev : {},
			);
			return;
		}
		if (activeTab !== "images") {
			return;
		}
		const basePaths = selectedFiles.slice(0, MAX_PREVIEW_IMAGES);
		const paths =
			focusedImagePath && !basePaths.includes(focusedImagePath)
				? [...basePaths, focusedImagePath]
				: basePaths;
		const cache = dimensionsCacheRef.current;
		const pathsToFetch = paths.filter((p) => cache[p] === undefined);
		const next: Record<string, { width: number; height: number } | null> = {};
		for (const p of paths) {
			if (cache[p] !== undefined) next[p] = cache[p];
		}
		if (pathsToFetch.length === 0) {
			setPreviewDimensions((prev) =>
				dimensionsEqual(prev, next) ? prev : next,
			);
			return;
		}
		let cancelled = false;
		Promise.all(
			pathsToFetch.map(async (path) => {
				try {
					const d = await invoke<{ width: number; height: number }>(
						"get_image_dimensions",
						{ path },
					);
					return { path, dimensions: d } as const;
				} catch {
					return { path, dimensions: null } as const;
				}
			}),
		).then((results) => {
			if (cancelled) return;
			const nextCopy = { ...next };
			for (const { path, dimensions } of results) {
				dimensionsCacheRef.current[path] = dimensions;
				nextCopy[path] = dimensions;
			}
			setPreviewDimensions((prev) =>
				dimensionsEqual(prev, nextCopy) ? prev : nextCopy,
			);
		});
		return () => {
			cancelled = true;
		};
	}, [activeTab, selectedFiles, focusedImagePath]);

	return previewDimensions;
}
