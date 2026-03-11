import { describe, it, expect } from "vitest";
import { dirname, basename, stem, getOutputPath } from "./utils";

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
    expect(getOutputPath("/a/b.png", "/out", "tiff")).toBe("/out/b.tiff");
  });
});
