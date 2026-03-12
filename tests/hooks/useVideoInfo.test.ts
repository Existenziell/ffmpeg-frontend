import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { useVideoInfo } from "@/hooks/useVideoInfo";

const mockInvoke = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({
	invoke: (...args: unknown[]) => mockInvoke(...args),
}));

describe("useVideoInfo", () => {
	beforeEach(() => {
		mockInvoke.mockReset();
	});

	it("returns nulls when activeTab is not video", () => {
		const { result } = renderHook(() => useVideoInfo("images", ["/v.mp4"]));
		expect(result.current.videoDuration).toBeNull();
		expect(result.current.videoFileSize).toBeNull();
		expect(result.current.videoFormat).toBeNull();
		expect(mockInvoke).not.toHaveBeenCalled();
	});

	it("returns nulls when selectedFiles length is not 1", () => {
		const { result } = renderHook(() => useVideoInfo("video", []));
		expect(result.current.videoDuration).toBeNull();
		expect(result.current.videoFileSize).toBeNull();
		expect(result.current.videoFormat).toBeNull();
	});

	it("fetches duration and format when on video tab with one file", async () => {
		mockInvoke.mockImplementation((cmd: string) => {
			if (cmd === "get_video_info") {
				return Promise.resolve({
					duration_sec: 42.5,
					format_name: "mov,mp4,m4a",
				});
			}
			if (cmd === "get_metadata") {
				return Promise.resolve(
					JSON.stringify({ format: { size: "1048576" } }),
				);
			}
			return Promise.reject(new Error("unknown"));
		});

		const { result } = renderHook(() =>
			useVideoInfo("video", ["/clip.mp4"]),
		);

		await waitFor(() => {
			expect(result.current.videoDuration).toBe(42.5);
		});
		expect(result.current.videoFormat).toBe("mov,mp4,m4a");
	});
});
