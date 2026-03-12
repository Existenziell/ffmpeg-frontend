import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { Nav } from "@/components/Nav";

describe("Nav", () => {
  it("renders all tab labels", () => {
    const onTabChange = vi.fn();
    render(
      <Nav activeTab="images" appBusy={false} onTabChange={onTabChange} />,
    );
    expect(screen.getByRole("button", { name: /images/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /video/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /svg/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /metadata/i })).toBeDefined();
  });

  it("marks active tab with active class", () => {
    const onTabChange = vi.fn();
    render(
      <Nav activeTab="video" appBusy={false} onTabChange={onTabChange} />,
    );
    const videoBtn = screen.getByRole("button", { name: /video/i });
    expect(videoBtn.className).toContain("active");
  });

  it("calls onTabChange when a tab is clicked", () => {
    const onTabChange = vi.fn();
    render(
      <Nav activeTab="images" appBusy={false} onTabChange={onTabChange} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /metadata/i }));
    expect(onTabChange).toHaveBeenCalledWith("metadata");
  });

  it("does not call onTabChange when appBusy and tab is clicked", () => {
    const onTabChange = vi.fn();
    render(
      <Nav activeTab="images" appBusy onTabChange={onTabChange} />,
    );
    const btn = screen.getByRole("button", { name: /video/i });
    fireEvent.click(btn);
    expect(onTabChange).not.toHaveBeenCalled();
  });
});
