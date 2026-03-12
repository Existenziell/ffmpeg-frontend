import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { InfoPanel } from "@/components/InfoPanel";

vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc: (path: string) => `file://${path}`,
}));

const defaultProps = {
  activeTab: "images" as const,
  focusedImagePath: null as string | null,
  focusedImageExif: null as Record<string, string> | null,
  previewDimensions: {} as Record<string, { width: number; height: number } | null>,
  selectedFiles: [] as string[],
  videoFileSize: null as number | null,
  videoDuration: null as number | null,
  videoFormat: null as string | null,
};

describe("InfoPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns null when no image or video to show", () => {
    const { container } = render(<InfoPanel {...defaultProps} />);
    expect(container.firstChild).toBeNull();
  });

  it("returns null when activeTab is metadata and no media", () => {
    const { container } = render(
      <InfoPanel
        {...defaultProps}
        activeTab="metadata"
        selectedFiles={["/some/vid.mp4"]}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("renders image section when activeTab is images and focusedImagePath is set", () => {
    render(
      <InfoPanel
        {...defaultProps}
        activeTab="images"
        focusedImagePath="/path/to/photo.jpg"
        focusedImageExif={{}}
        previewDimensions={{}}
      />,
    );
    expect(screen.getByText("photo.jpg")).toBeDefined();
  });

  it("renders video section when activeTab is video and one file selected", () => {
    render(
      <InfoPanel
        {...defaultProps}
        activeTab="video"
        selectedFiles={["/path/to/clip.mp4"]}
        videoDuration={10.5}
      />,
    );
    expect(screen.getByText("clip.mp4")).toBeDefined();
    expect(screen.getByText(/10\.5s/)).toBeDefined();
  });

  it("shows file size for video when videoFileSize is provided", () => {
    render(
      <InfoPanel
        {...defaultProps}
        activeTab="video"
        selectedFiles={["/v.mp4"]}
        videoFileSize={1024 * 1024}
      />,
    );
    expect(screen.getByText(/1\.0 MB/)).toBeDefined();
  });

  it("shows format for video when videoFormat is provided", () => {
    render(
      <InfoPanel
        {...defaultProps}
        activeTab="video"
        selectedFiles={["/v.mp4"]}
        videoFormat="mov,mp4,m4a,3gp,3g2,mj2"
      />,
    );
    expect(screen.getByText("Format")).toBeDefined();
    expect(screen.getByText("mov,mp4,m4a,3gp,3g2,mj2")).toBeDefined();
  });
});
