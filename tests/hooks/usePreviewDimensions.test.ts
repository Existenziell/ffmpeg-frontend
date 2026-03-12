import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { usePreviewDimensions } from "@/hooks/usePreviewDimensions";

const mockInvoke = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({
	invoke: (...args: unknown[]) => mockInvoke(...args),
}));

describe("usePreviewDimensions", () => {
	beforeEach(() => {
		mockInvoke.mockReset();
	});

	it("returns empty object when selectedFiles is empty", () => {
		const { result } = renderHook(() =>
			usePreviewDimensions("images", [], null),
		);
		expect(result.current).toEqual({});
		expect(mockInvoke).not.toHaveBeenCalled();
	});

	it("returns empty object when activeTab is not images", () => {
		const { result } = renderHook(() =>
			usePreviewDimensions("video", ["/a.jpg"], null),
		);
		expect(result.current).toEqual({});
		expect(mockInvoke).not.toHaveBeenCalled();
	});

	it("fetches dimensions for image paths and returns them", async () => {
		mockInvoke.mockImplementation(() =>
			Promise.resolve({ width: 100, height: 200 }),
		);
		const { result } = renderHook(() =>
			usePreviewDimensions("images", ["/a.jpg"], null),
		);

		expect(mockInvoke).toHaveBeenCalledWith("get_image_dimensions", {
			path: "/a.jpg",
		});

		await waitFor(
			() => {
				expect(result.current["/a.jpg"]).toEqual({
					width: 100,
					height: 200,
				});
			},
			{ timeout: 2000 },
		);
	});

	it("returns null for path when invoke rejects", async () => {
		mockInvoke.mockImplementation(() =>
			Promise.reject(new Error("read error")),
		);
		const { result } = renderHook(() =>
			usePreviewDimensions("images", ["/bad.jpg"], null),
		);

		await waitFor(
			() => {
				expect(result.current["/bad.jpg"]).toBeNull();
			},
			{ timeout: 2000 },
		);
	});
});
