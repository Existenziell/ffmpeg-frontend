import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { ThemeProvider, useTheme } from "@/contexts/ThemeContext";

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

function Consumer() {
  const { theme, toggleTheme } = useTheme();
  return (
    <div>
      <span data-testid="theme">{theme}</span>
      <button type="button" onClick={toggleTheme}>
        Toggle
      </button>
    </div>
  );
}

describe("ThemeContext", () => {
  it("useTheme throws when used outside ThemeProvider", () => {
    expect(() => render(<Consumer />)).toThrow(
      "useTheme must be used within a ThemeProvider",
    );
  });

  it("ThemeProvider provides initial theme and toggleTheme", () => {
    render(
      <ThemeProvider>
        <Consumer />
      </ThemeProvider>,
    );
    expect(screen.getByTestId("theme").textContent).toBe("light");
  });

  it("toggleTheme flips theme", () => {
    render(
      <ThemeProvider>
        <Consumer />
      </ThemeProvider>,
    );
    const btn = screen.getByRole("button", { name: "Toggle" });
    expect(screen.getByTestId("theme").textContent).toBe("light");
    act(() => {
      btn.click();
    });
    expect(screen.getByTestId("theme").textContent).toBe("dark");
    act(() => {
      btn.click();
    });
    expect(screen.getByTestId("theme").textContent).toBe("light");
  });
});
