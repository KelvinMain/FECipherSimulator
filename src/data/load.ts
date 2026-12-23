import season1 from "./season1.json";
import starters from "./starters.json";
import type { CardDef } from "../engine/types";

export interface Season1Data {
  cards: CardDef[];
}

export interface StarterDeck {
  name: string;
  mainCharacter: string;
  cards: Record<string, number>;
}

export function loadCards(): Record<string, CardDef> {
  const cards = (season1 as Season1Data).cards;
  return Object.fromEntries(cards.map((card) => [card.id, card]));
}

export function loadCardList(): CardDef[] {
  return (season1 as Season1Data).cards;
}

export function loadStarters(): Record<string, StarterDeck> {
  return starters as Record<string, StarterDeck>;
}

const IMAGE_EXTS = [".png", ".jpg"];

export function cardNumberId(printId: string): string {
  const match = printId.match(/^([A-Za-z]\d{2}-\d{3})/);
  return match ? match[1].toUpperCase() : printId.replace(/\+$/, "");
}

function addImageNames(names: Set<string>, base: string): void {
  for (const ext of IMAGE_EXTS) names.add(`${base}${ext}`);
}

export function cardImageCandidates(card: CardDef): string[] {
  const names = new Set<string>();
  const prints = card.prints?.length ? card.prints : [card.id];
  for (const printId of [...prints, card.id, card.printId]) {
    if (!printId) continue;
    addImageNames(names, cardNumberId(printId));
    addImageNames(names, printId);
    addImageNames(names, printId.replace("+", ""));
    if (!printId.endsWith("+")) addImageNames(names, `${printId}+`);
  }
  return [...names];
}
