import fs from "node:fs";
import path from "node:path";

const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp"]);

export function listCardImages(root: string): string[] {
  if (!fs.existsSync(root)) return [];
  const found: string[] = [];

  const walk = (dir: string, prefix: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, relative);
        continue;
      }
      if (IMAGE_EXTS.has(path.extname(entry.name).toLowerCase())) found.push(relative.replace(/\\/g, "/"));
    }
  };

  walk(root, "");
  return found.sort();
}

export function resolveCardImage(root: string, relativeName: string): string | null {
  const cleaned = relativeName.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!cleaned || cleaned.includes("..")) return null;
  const resolvedRoot = path.resolve(root);
  const direct = path.resolve(resolvedRoot, cleaned);
  if (direct.startsWith(resolvedRoot) && fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;

  const wanted = path.basename(cleaned).toLowerCase();
  for (const file of listCardImages(resolvedRoot)) {
    if (path.basename(file).toLowerCase() === wanted) {
      return path.resolve(resolvedRoot, file);
    }
  }
  return null;
}
