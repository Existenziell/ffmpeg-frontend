import { useState, useEffect } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import type { RefObject } from "react";
import type { TabId } from "@/constants";
import { splitPathsByType } from "@/utils";

/**
 * Tauri: subscribe to webview drag-drop; update drag state and pending drop paths/tab.
 */
export function useDragDrop(
	isTauri: boolean,
	activeTabRef: RefObject<TabId>,
	setActiveTab: (id: TabId) => void,
) {
	const [isDraggingOver, setIsDraggingOver] = useState(false);
	const [pendingDrop, setPendingDrop] = useState<string[] | null>(null);

	useEffect(() => {
		if (!isTauri) return;
		let unlisten: (() => void) | null = null;
		getCurrentWebview()
			.onDragDropEvent((event) => {
				const t = event.payload.type;
				if (t === "over") {
					setIsDraggingOver(true);
				} else if (t === "drop") {
					const paths = (event.payload.paths ?? []).map((p: string) =>
						p.startsWith("file://") ? p.slice(7) : p,
					);
					const { imagePaths, videoPaths } = splitPathsByType(paths);
					const currentTab = activeTabRef.current;
					if (currentTab === "metadata") {
						const metaPaths = [...imagePaths, ...videoPaths];
						if (metaPaths.length > 0) {
							setPendingDrop(metaPaths);
						}
					} else if (imagePaths.length > 0) {
						setPendingDrop(imagePaths);
						if (currentTab !== "svg") setActiveTab("images");
					} else if (videoPaths.length > 0) {
						setPendingDrop([videoPaths[0]]);
						setActiveTab("video");
					}
					setIsDraggingOver(false);
				} else {
					setIsDraggingOver(false);
				}
			})
			.then((fn) => {
				unlisten = fn;
			});
		return () => {
			unlisten?.();
		};
	}, [isTauri, activeTabRef, setActiveTab]);

	return { isDraggingOver, pendingDrop, setPendingDrop };
}
