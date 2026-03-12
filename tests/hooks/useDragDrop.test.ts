import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { useDragDrop } from "@/hooks/useDragDrop";
import type { TabId } from "@/constants";

let dragDropHandler: ((event: { payload: { type: string; paths?: string[] } }) => void) | null = null;

vi.mock("@tauri-apps/api/webview", () => ({
	getCurrentWebview: () => ({
		onDragDropEvent: (cb: (event: { payload: { type: string; paths?: string[] } }) => void) => {
			dragDropHandler = cb;
			return Promise.resolve(() => {});
		},
	}),
}));

describe("useDragDrop", () => {
	beforeEach(() => {
		dragDropHandler = null;
	});

	it("returns initial state when isTauri is false", () => {
		const activeTabRef = { current: "images" as TabId };
		const setActiveTab = vi.fn();
		const { result } = renderHook(() =>
			useDragDrop(false, activeTabRef, setActiveTab),
		);
		expect(result.current.isDraggingOver).toBe(false);
		expect(result.current.pendingDrop).toBeNull();
		expect(typeof result.current.setPendingDrop).toBe("function");
		expect(setActiveTab).not.toHaveBeenCalled();
	});

	it("when isTauri is true, updates isDraggingOver on over and drop", async () => {
		const activeTabRef = { current: "images" as TabId };
		const setActiveTab = vi.fn();
		const { result } = renderHook(() =>
			useDragDrop(true, activeTabRef, setActiveTab),
		);

		await waitFor(() => {
			expect(dragDropHandler).not.toBeNull();
		});

		act(() => {
			dragDropHandler!({ payload: { type: "over" } });
		});
		expect(result.current.isDraggingOver).toBe(true);

		act(() => {
			dragDropHandler!({
				payload: { type: "drop", paths: ["/tmp/photo.jpg"] },
			});
		});
		expect(result.current.isDraggingOver).toBe(false);
		expect(result.current.pendingDrop).toEqual(["/tmp/photo.jpg"]);
	});

	it("strips file:// prefix from dropped paths", async () => {
		const activeTabRef = { current: "images" as TabId };
		const setActiveTab = vi.fn();
		const { result } = renderHook(() =>
			useDragDrop(true, activeTabRef, setActiveTab),
		);

		await waitFor(() => {
			expect(dragDropHandler).not.toBeNull();
		});

		act(() => {
			dragDropHandler!({
				payload: { type: "drop", paths: ["file:///tmp/photo.jpg"] },
			});
		});
		expect(result.current.pendingDrop).toEqual(["/tmp/photo.jpg"]);
	});

	it("setPendingDrop updates pendingDrop", async () => {
		const activeTabRef = { current: "images" as TabId };
		const setActiveTab = vi.fn();
		const { result } = renderHook(() =>
			useDragDrop(false, activeTabRef, setActiveTab),
		);

		act(() => {
			result.current.setPendingDrop(["/a.jpg"]);
		});
		expect(result.current.pendingDrop).toEqual(["/a.jpg"]);

		act(() => {
			result.current.setPendingDrop(null);
		});
		expect(result.current.pendingDrop).toBeNull();
	});
});
