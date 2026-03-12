import { describe, it, expect } from "vitest";
import { render, act, waitFor } from "@testing-library/react";
import { useState } from "react";
import { useFocusedImageSync } from "@/hooks/useFocusedImageSync";

function TestWrapper() {
	const [activeTab, setActiveTab] = useState<"images" | "video">("images");
	const [selectedFiles, setSelectedFiles] = useState<string[]>([]);
	const [focusedImagePath, setFocusedImagePath] = useState<string | null>(
		null,
	);
	useFocusedImageSync(
		activeTab,
		selectedFiles,
		focusedImagePath,
		setFocusedImagePath,
	);
	return (
		<div>
			<span data-testid="focused">{focusedImagePath ?? "null"}</span>
			<button
				type="button"
				onClick={() => setSelectedFiles([])}
				aria-label="clear"
			/>
			<button
				type="button"
				onClick={() => setSelectedFiles(["/a.jpg"])}
				aria-label="one"
			/>
			<button
				type="button"
				onClick={() => setSelectedFiles(["/a.jpg", "/b.jpg"])}
				aria-label="two"
			/>
			<button
				type="button"
				onClick={() => setFocusedImagePath("/a.jpg")}
				aria-label="focus-a"
			/>
			<button
				type="button"
				onClick={() => setSelectedFiles(["/b.jpg"])}
				aria-label="only-b"
			/>
			<button
				type="button"
				onClick={() => setSelectedFiles(["/b.jpg", "/c.jpg"])}
				aria-label="b-and-c"
			/>
			<button
				type="button"
				onClick={() => setActiveTab("video")}
				aria-label="tab-video"
			/>
		</div>
	);
}

describe("useFocusedImageSync", () => {
	it("clears focused path when selection becomes empty", () => {
		const { getByTestId, getByRole } = render(<TestWrapper />);
		act(() => {
			getByRole("button", { name: "one" }).click();
		});
		expect(getByTestId("focused").textContent).toBe("/a.jpg");
		act(() => {
			getByRole("button", { name: "clear" }).click();
		});
		expect(getByTestId("focused").textContent).toBe("null");
	});

	it("sets focused to single file when selection has one file", () => {
		const { getByTestId, getByRole } = render(<TestWrapper />);
		act(() => {
			getByRole("button", { name: "one" }).click();
		});
		expect(getByTestId("focused").textContent).toBe("/a.jpg");
	});

	it("clears focused when focused path is no longer in selection", async () => {
		const { getByTestId, getByRole } = render(<TestWrapper />);
		// Selection [/b.jpg, /c.jpg], then focus /a.jpg (not in selection) — effect should clear focus
		act(() => {
			getByRole("button", { name: "b-and-c" }).click();
		});
		act(() => {
			getByRole("button", { name: "focus-a" }).click();
		});
		await waitFor(() => {
			expect(getByTestId("focused").textContent).toBe("null");
		});
	});
});
