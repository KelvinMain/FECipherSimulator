import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { listCardImages, resolveCardImage } from "../src/data/cardFiles";

describe("card image files", () => {
  it("finds images in the cards folder and in subfolders", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cipher-cards-"));
    fs.mkdirSync(path.join(root, "starter"));
    fs.writeFileSync(path.join(root, "B01-001.png"), "booster");
    fs.writeFileSync(path.join(root, "starter", "S01-001.png"), "starter");

    expect(listCardImages(root)).toEqual(["B01-001.png", "starter/S01-001.png"]);
    expect(resolveCardImage(root, "B01-001.png")).toBe(path.join(root, "B01-001.png"));
    expect(resolveCardImage(root, "S01-001.png")).toBe(path.join(root, "starter", "S01-001.png"));
    expect(resolveCardImage(root, "../secret.png")).toBeNull();
  });
});
