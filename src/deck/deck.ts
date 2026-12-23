import type { CardDef } from "../engine/types";

export interface DeckList {
  name: string;
  mainCharacterId: string;
  cards: Record<string, number>;
}

export interface DeckIssue {
  message: string;
}

export function deckSize(deck: DeckList): number {
  return Object.values(deck.cards).reduce((sum, n) => sum + n, 0);
}

export function expandDeck(deck: DeckList): string[] {
  const ids: string[] = [];
  for (const [id, count] of Object.entries(deck.cards)) {
    for (let i = 0; i < count; i += 1) ids.push(id);
  }
  return ids;
}

export function validateDeck(deck: DeckList, catalog: Record<string, CardDef>): DeckIssue[] {
  const issues: DeckIssue[] = [];
  const size = deckSize(deck);
  if (size < 50) issues.push({ message: `Deck has ${size} cards; 50 are required.` });
  const mc = catalog[deck.mainCharacterId];
  if (!mc) issues.push({ message: "Main Character is missing from the card pool." });
  else if (mc.cost !== 1) issues.push({ message: "Main Character must have a deployment cost of 1." });
  if ((deck.cards[deck.mainCharacterId] ?? 0) < 1) {
    issues.push({ message: "Main Character must be included in the deck." });
  }

  const byName = new Map<string, number>();
  for (const [id, count] of Object.entries(deck.cards)) {
    const card = catalog[id];
    if (!card) {
      issues.push({ message: `Unknown card ${id}.` });
      continue;
    }
    if (count < 1) issues.push({ message: `${id} has an invalid count.` });
    byName.set(card.cardName, (byName.get(card.cardName) ?? 0) + count);
  }
  const unlimitedNames = new Set<string>();
  for (const [id] of Object.entries(deck.cards)) {
    const card = catalog[id];
    if (card?.skills.some((skill) => /5 or more cards with the same Card Na(?:me|me as this card)|same Card Came as this card/i.test(skill))) {
      unlimitedNames.add(card.cardName);
    }
  }
  for (const [name, count] of byName) {
    if (count > 4 && !unlimitedNames.has(name)) issues.push({ message: `${name} has ${count} copies; the limit is 4.` });
  }
  return issues;
}

export function parseDeckText(text: string, catalog: Record<string, CardDef>): DeckList {
  const cards: Record<string, number> = {};
  let mainCharacterId = "";
  const byName = new Map(Object.values(catalog).map((card) => [card.cardName.toLowerCase(), card.id]));
  const byTitle = new Map(Object.values(catalog).map((card) => [`${card.name}, ${card.title}`.toLowerCase(), card.id]));

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || line.startsWith("//")) continue;
    const mc = line.match(/^(?:MC|Main Character)\s*[:\-]?\s*(.+)$/i);
    if (mc) {
      mainCharacterId = resolveCardToken(mc[1], catalog, byName, byTitle);
      continue;
    }
    const match = line.match(/^(?:(\d+)\s*[xX×]?\s+)?([A-Z0-9+\-()]+|\S.*)$/);
    if (!match) continue;
    const count = match[1] ? Number(match[1]) : 1;
    const token = match[2].replace(/\(MC\)/i, "").trim();
    const id = resolveCardToken(token, catalog, byName, byTitle);
    cards[id] = (cards[id] ?? 0) + count;
    if (/\(MC\)/i.test(line) || /main character/i.test(line)) mainCharacterId = id;
  }

  if (!mainCharacterId) {
    const costOne = Object.keys(cards).find((id) => catalog[id]?.cost === 1);
    if (costOne) mainCharacterId = costOne;
  }
  return { name: "Imported Deck", mainCharacterId, cards };
}

function resolveCardToken(
  token: string,
  catalog: Record<string, CardDef>,
  byName: Map<string, string>,
  byTitle: Map<string, string>,
): string {
  const cleaned = token.replace(/\+$/, "").replace(/ST\+?$/, (m) => m).trim();
  const upper = cleaned.toUpperCase();
  if (catalog[upper]) return upper;
  if (catalog[cleaned]) return cleaned;
  const noPlus = upper.replace("+", "");
  const found = Object.keys(catalog).find((id) => id === noPlus || catalog[id].prints?.includes(upper) || catalog[id].prints?.includes(token));
  if (found) return found;
  const named = byName.get(token.toLowerCase()) ?? byTitle.get(token.toLowerCase());
  if (named) return named;
  throw new Error(`Could not resolve card "${token}".`);
}

export function formatDeckText(deck: DeckList): string {
  const lines = [`MC ${deck.mainCharacterId}`];
  for (const id of Object.keys(deck.cards).sort()) {
    lines.push(`${deck.cards[id]} ${id}`);
  }
  return `${lines.join("\n")}\n`;
}

export function starterToDeck(id: string, starter: { name: string; mainCharacter: string; cards: Record<string, number> }): DeckList {
  return { name: starter.name, mainCharacterId: starter.mainCharacter, cards: { ...starter.cards } };
}

export function changeCardCount(deck: DeckList, id: string, delta: number): DeckList {
  const cards = { ...deck.cards };
  const next = (cards[id] ?? 0) + delta;
  if (next <= 0) delete cards[id];
  else cards[id] = next;
  const mainCharacterId = cards[deck.mainCharacterId] ? deck.mainCharacterId : Object.keys(cards)[0] ?? "";
  return { ...deck, cards, mainCharacterId };
}

export function clearDeck(): DeckList {
  return { name: "Custom Deck", mainCharacterId: "", cards: {} };
}

export function pickAiStarter(
  choice: string,
  starters: Record<string, unknown>,
  random: () => number = Math.random,
): string {
  const ids = Object.keys(starters);
  if (choice !== "random") return choice;
  if (!ids.length) return choice;
  return ids[Math.min(ids.length - 1, Math.floor(random() * ids.length))];
}
