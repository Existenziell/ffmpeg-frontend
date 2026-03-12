import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { useFfmpegCheck } from "@/hooks/useFfmpegCheck";

const mockInvoke = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({
	invoke: (...args: unknown[]) => mockInvoke(...args),
}));

describe("useFfmpegCheck", () => {
	beforeEach(() => {
		mockInvoke.mockReset();
	});

	it("calls check_ffmpeg on mount", () => {
		mockInvoke.mockResolvedValue(null);
		renderHook(() => useFfmpegCheck());
		expect(mockInvoke).toHaveBeenCalledTimes(1);
		expect(mockInvoke).toHaveBeenCalledWith("check_ffmpeg");
	});

	it("returns ffmpegCheck when invoke resolves", async () => {
		const result = {
			ffmpeg_available: true,
			ffprobe_available: true,
			ffmpeg_version: "1.0",
			ffprobe_version: "1.0",
			exiftool_available: true,
		};
		mockInvoke.mockResolvedValue(result);
		const { result: hookResult } = renderHook(() => useFfmpegCheck());
		expect(hookResult.current.ffmpegCheck).toBeNull();
		expect(hookResult.current.checkError).toBeNull();
		await waitFor(() => {
			expect(hookResult.current.ffmpegCheck).toEqual(result);
		});
		expect(hookResult.current.checkError).toBeNull();
	});

	it("returns checkError when invoke rejects", async () => {
		mockInvoke.mockRejectedValue(new Error("FFmpeg not found"));
		const { result: hookResult } = renderHook(() => useFfmpegCheck());
		await waitFor(() => {
			expect(hookResult.current.checkError).toBe("Error: FFmpeg not found");
		});
		expect(hookResult.current.ffmpegCheck).toBeNull();
	});
});
