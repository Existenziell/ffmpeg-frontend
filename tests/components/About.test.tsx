import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { About } from "@/components/About";

describe("About", () => {
  it("returns null when open is false", () => {
    const { container } = render(
      <About open={false} onClose={() => {}} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("renders modal when open is true", () => {
    render(<About open onClose={() => {}} />);
    expect(screen.getByRole("dialog", { name: /about ffmpeg frontend/i })).toBeDefined();
    expect(screen.getByText(/version 0\.1\.0/i)).toBeDefined();
  });

  it("calls onClose when backdrop is clicked", () => {
    const onClose = vi.fn();
    render(<About open onClose={onClose} />);
    const backdrop = screen.getByTestId("modal-backdrop");
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("calls onClose when Close button is clicked", () => {
    const onClose = vi.fn();
    render(<About open onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: /^close$/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
