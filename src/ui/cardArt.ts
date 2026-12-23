import { cardImageCandidates } from "../data/load";
import type { CardDef } from "../engine/types";

let available = new Map<string, string>();
let loaded = false;
const listeners = new Set<() => void>();

function remember(files: string[]): void {
  const next = new Map<string, string>();
  for (const file of files) {
    const base = file.split("/").pop()?.toLowerCase();
    if (base && !next.has(base)) next.set(base, file);
  }
  available = next;
  loaded = true;
  listeners.forEach((listener) => listener());
}

export function subscribeCardArt(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function loadCardArtIndex(): Promise<void> {
  try {
    if (window.cipher?.listImages) {
      remember(await window.cipher.listImages());
      return;
    }
    const response = await fetch("/cards-index");
    remember(response.ok ? ((await response.json()) as string[]) : []);
  } catch {
    remember([]);
  }
}

export function imageUrl(fileName: string): string {
  if (window.cipher) return window.cipher.imageUrl(fileName);
  return `/cards/${fileName.split("/").map(encodeURIComponent).join("/")}`;
}

export function cardImageUrls(card: CardDef): string[] {
  const candidates = cardImageCandidates(card);
  if (!loaded) return candidates.slice(0, 2).map(imageUrl);
  return candidates
    .map((name) => available.get(name.toLowerCase()))
    .filter((file): file is string => Boolean(file))
    .map(imageUrl);
}

export function missingArtHint(card: CardDef): string {
  return `${cardImageCandidates(card)[0] ?? `${card.id}.png`}`;
}
