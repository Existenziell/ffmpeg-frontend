import { useEffect } from "react";
import type { TabId } from "@/constants";

/**
 * Keep focused image in sync with selection on images tab (clear when empty/one,
 * or when focused path leaves selection).
 */
export function useFocusedImageSync(
	activeTab: TabId,
	selectedFiles: string[],
	focusedImagePath: string | null,
	setFocusedImagePath: (path: string | null) => void,
) {
	useEffect(() => {
		if (activeTab !== "images") return;
		if (selectedFiles.length === 0) {
			setFocusedImagePath(null);
			return;
		}
		if (selectedFiles.length === 1) {
			setFocusedImagePath(selectedFiles[0]);
			return;
		}
		if (
			focusedImagePath !== null &&
			!selectedFiles.includes(focusedImagePath)
		) {
			setFocusedImagePath(null);
		}
	}, [activeTab, selectedFiles, focusedImagePath, setFocusedImagePath]);
}
