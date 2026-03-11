import { describe, it, expect } from "vitest";
import {
  dirname,
  basename,
  stem,
  getOutputPath,
  splitPathsByType,
} from "@/utils";

describe("dirname", () => {
  it("returns parent directory", () => {
    expect(dirname("/Users/me/photos/img.jpg")).toBe("/Users/me/photos");
  });

  it("handles single-level path", () => {
    expect(dirname("/file.txt")).toBe("");
  });

  it("returns input unchanged when no slash", () => {
    expect(dirname("file.txt")).toBe("file.txt");
  });

  it("handles trailing directory component", () => {
    expect(dirname("/a/b/c")).toBe("/a/b");
  });
});

describe("basename", () => {
  it("extracts filename from path", () => {
    expect(basename("/Users/me/photos/img.jpg")).toBe("img.jpg");
  });

  it("returns input when no directory", () => {
    expect(basename("img.jpg")).toBe("img.jpg");
  });

  it("handles path with multiple slashes", () => {
    expect(basename("/a/b/c/d.txt")).toBe("d.txt");
  });
});

describe("stem", () => {
  it("removes extension", () => {
    expect(stem("/path/to/photo.jpg")).toBe("photo");
  });

  it("keeps only the last extension removed", () => {
    expect(stem("/path/archive.tar.gz")).toBe("archive.tar");
  });

  it("handles no extension", () => {
    expect(stem("/path/to/Makefile")).toBe("Makefile");
  });

  it("handles dotfile (treated as extension)", () => {
    expect(stem("/path/.gitignore")).toBe("");
  });
});

describe("getOutputPath", () => {
  it("uses outputDir when provided", () => {
    expect(getOutputPath("/photos/img.heic", "/output", "webp")).toBe(
      "/output/img.webp",
    );
  });

  it("falls back to input directory when outputDir is null", () => {
    expect(getOutputPath("/photos/img.heic", null, "png")).toBe(
      "/photos/img.png",
    );
  });

  it("handles multi-dot filenames", () => {
    expect(getOutputPath("/dir/my.photo.raw.heic", null, "jpg")).toBe(
      "/dir/my.photo.raw.jpg",
    );
  });

  it("works with different formats", () => {
    expect(getOutputPath("/a/b.png", "/out", "avif")).toBe("/out/b.avif");
    expect(getOutputPath("/a/b.png", "/out", "svg")).toBe("/out/b.svg");
  });
});

describe("splitPathsByType", () => {
  it("splits image and video paths", () => {
    const paths = [
      "/a/photo.jpg",
      "/b/vid.mp4",
      "/c/img.png",
      "/d/movie.mov",
    ];
    const { imagePaths, videoPaths } = splitPathsByType(paths);
    expect(imagePaths).toEqual(["/a/photo.jpg", "/c/img.png"]);
    expect(videoPaths).toEqual(["/b/vid.mp4", "/d/movie.mov"]);
  });

  it("handles all image extensions", () => {
    const paths = [
      "/f.heic",
      "/f.heif",
      "/f.jpeg",
      "/f.webp",
      "/f.avif",
      "/f.gif",
    ];
    const { imagePaths, videoPaths } = splitPathsByType(paths);
    expect(imagePaths).toHaveLength(6);
    expect(videoPaths).toHaveLength(0);
  });

  it("handles all video extensions", () => {
    const paths = ["/f.mp4", "/f.mov", "/f.mkv", "/f.webm", "/f.avi"];
    const { imagePaths, videoPaths } = splitPathsByType(paths);
    expect(imagePaths).toHaveLength(0);
    expect(videoPaths).toHaveLength(5);
  });

  it("ignores unknown extensions", () => {
    const paths = ["/a/doc.pdf", "/b/photo.jpg", "/c/data.txt"];
    const { imagePaths, videoPaths } = splitPathsByType(paths);
    expect(imagePaths).toEqual(["/b/photo.jpg"]);
    expect(videoPaths).toHaveLength(0);
  });

  it("is case-insensitive for extensions", () => {
    const paths = ["/f.JPG", "/f.HEIC", "/f.MP4"];
    const { imagePaths, videoPaths } = splitPathsByType(paths);
    expect(imagePaths).toEqual(["/f.JPG", "/f.HEIC"]);
    expect(videoPaths).toEqual(["/f.MP4"]);
  });

  it("returns empty arrays for empty input", () => {
    const { imagePaths, videoPaths } = splitPathsByType([]);
    expect(imagePaths).toEqual([]);
    expect(videoPaths).toEqual([]);
  });
});
