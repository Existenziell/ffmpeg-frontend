import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { Header } from "@/components/Header";

const localStorageMock = {
  getItem: vi.fn(() => null),
  setItem: vi.fn(),
  clear: vi.fn(),
  removeItem: vi.fn(),
  key: vi.fn(),
  length: 0,
};
beforeEach(() => {
  vi.stubGlobal("localStorage", localStorageMock);
  localStorageMock.getItem.mockReturnValue(null);
});

describe("Header", () => {
  it("renders title and About button", () => {
    const onAboutClick = vi.fn();
    render(
      <ThemeProvider>
        <Header appBusy={false} onAboutClick={onAboutClick} />
      </ThemeProvider>,
    );
    expect(screen.getByRole("heading", { name: /ffmpeg frontend/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /about/i })).toBeDefined();
  });

  it("shows Working when appBusy is true", () => {
    render(
      <ThemeProvider>
        <Header appBusy onAboutClick={() => {}} />
      </ThemeProvider>,
    );
    expect(screen.getByText(/working…/i)).toBeDefined();
  });

  it("calls onAboutClick when About is clicked", () => {
    const onAboutClick = vi.fn();
    render(
      <ThemeProvider>
        <Header appBusy={false} onAboutClick={onAboutClick} />
      </ThemeProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: /about/i }));
    expect(onAboutClick).toHaveBeenCalledTimes(1);
  });

  it("has theme toggle button", () => {
    render(
      <ThemeProvider>
        <Header appBusy={false} onAboutClick={() => {}} />
      </ThemeProvider>,
    );
    expect(
      screen.getByRole("button", { name: /switch to dark theme/i }),
    ).toBeDefined();
  });
});
