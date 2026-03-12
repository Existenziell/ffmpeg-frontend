import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { useFocusedImageExif } from "@/hooks/useFocusedImageExif";

const mockInvoke = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({
	invoke: (...args: unknown[]) => mockInvoke(...args),
}));

describe("useFocusedImageExif", () => {
	beforeEach(() => {
		mockInvoke.mockReset();
	});

	it("returns null when focusedImagePath is null", () => {
		const { result } = renderHook(() => useFocusedImageExif(null));
		expect(result.current).toBeNull();
		expect(mockInvoke).not.toHaveBeenCalled();
	});

	it("fetches and returns EXIF when focusedImagePath is set", async () => {
		const raw = JSON.stringify([{ Make: "Canon", Model: "EOS R5" }]);
		mockInvoke.mockResolvedValue(raw);
		const { result } = renderHook(() =>
			useFocusedImageExif("/path/to/photo.jpg"),
		);

		expect(mockInvoke).toHaveBeenCalledWith("get_metadata_exif", {
			path: "/path/to/photo.jpg",
		});

		await waitFor(() => {
			expect(result.current).toEqual({
				Make: "Canon",
				Model: "EOS R5",
			});
		});
	});

	it("returns null when invoke rejects", async () => {
		mockInvoke.mockRejectedValue(new Error("exiftool failed"));
		const { result } = renderHook(() =>
			useFocusedImageExif("/path/to/photo.jpg"),
		);

		await waitFor(() => {
			expect(result.current).toBeNull();
		});
	});
});
