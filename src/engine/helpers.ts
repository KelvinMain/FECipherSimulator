import type { Area, CardDef, CardInstance, GameState, PlayerId, PlayerState, Unit } from "./types";

export function opponent(player: PlayerId): PlayerId {
  return player === 0 ? 1 : 0;
}

export function cloneState(state: GameState): GameState {
  return structuredClone(state);
}

export function topCard(unit: Unit): CardInstance {
  return unit.stack[unit.stack.length - 1];
}

export function unitDef(state: GameState, unit: Unit): CardDef {
  return state.cards[topCard(unit).cardId];
}

export function allUnits(player: PlayerState): Unit[] {
  return [...player.front, ...player.back];
}

export function findUnit(state: GameState, unitId: string): { player: PlayerState; unit: Unit } | null {
  for (const player of state.players) {
    const unit = allUnits(player).find((u) => u.instanceId === unitId);
    if (unit) return { player, unit };
  }
  return null;
}

export function unitNames(state: GameState, unit: Unit): string[] {
  const def = unitDef(state, unit);
  const names = new Set<string>([def.name]);
  const traitWords = new Set([
    "Hoshido", "Nohr", "Fang", "Blade of Light", "Brand", "Medallion", "Mirage",
    "Sword", "Lance", "Axe", "Bow", "Knife", "Tome", "Staff", "Dragonstone",
    "Flier", "Beast", "Armored", "Dragon", "Female", "Male",
  ]);
  for (const skill of def.skills) {
    if (/Unit Name is also/i.test(skill) || /treated as if its Unit Name is also/i.test(skill)) {
      const match =
        skill.match(/Unit Name is also "?([^"(.]+)"?/i) ||
        skill.match(/treated as if its Unit Name is also "?([^"(.]+)"?/i);
      if (match) {
        const alias = match[1].trim();
        if (!traitWords.has(alias)) names.add(alias);
      }
    }
    if (/also treated as "?Marth"?/i.test(skill) || /Unit Name is also "?Marth"?/i.test(skill)) {
      names.add("Marth");
    }
  }
  return [...names];
}

function cardNames(def: CardDef): string[] {
  const names = new Set<string>([def.name]);
  for (const skill of def.skills) {
    if (/Unit Name is also/i.test(skill) || /treated as if its Unit Name is also/i.test(skill) || /also treated as "?Marth"?/i.test(skill)) {
      const match = skill.match(/Unit Name is also "?([^"(.]+)"?/i) || skill.match(/treated as "?([^"(.]+)"?/i);
      if (match) names.add(match[1].trim());
      if (/Marth/i.test(skill)) names.add("Marth");
    }
  }
  return [...names];
}

export function sharesUnitName(state: GameState, a: Unit | CardDef, b: Unit | CardDef): boolean {
  const namesA = "stack" in a ? unitNames(state, a) : cardNames(a);
  const namesB = "stack" in b ? unitNames(state, b) : cardNames(b);
  return namesA.some((name) => namesB.includes(name));
}

export function log(state: GameState, message: string): void {
  state.log.push(message);
}

export function drawCards(state: GameState, player: PlayerState, count: number): void {
  for (let i = 0; i < count; i += 1) {
    refreshDeckIfNeeded(state, player);
    const card = player.deck.shift();
    if (card) player.hand.push(card);
  }
}

export function refreshDeckIfNeeded(state: GameState, player: PlayerState): void {
  if (player.deck.length > 0 || player.retreat.length === 0) return;
  player.deck = player.retreat;
  player.retreat = [];
  // deterministic reshuffle based on turn + remaining cards
  player.deck = player.deck
    .map((card, index) => ({ card, key: (index + 1) * (state.turn + 3) * (player.id + 5) }))
    .sort((a, b) => a.key - b.key)
    .map((entry) => entry.card);
  log(state, `Player ${player.id + 1} refreshed their deck.`);
}

export function takeFromHand(player: PlayerState, instanceId: string): CardInstance {
  const index = player.hand.findIndex((card) => card.instanceId === instanceId);
  if (index < 0) throw new Error("Card is not in hand.");
  return player.hand.splice(index, 1)[0];
}

export function faceUpBondSymbols(player: PlayerState, cards: GameState["cards"]): Set<string> {
  const symbols = new Set<string>();
  for (const bond of player.bonds) {
    if (!bond.faceUp) continue;
    for (const symbol of cards[bond.cardId].symbols) symbols.add(symbol);
  }
  return symbols;
}

export function canPayDeploy(state: GameState, player: PlayerState, def: CardDef, cost: number): boolean {
  if (player.bonds.length < player.deploymentSpent + cost) return false;
  if (def.symbols.length === 0) return true;
  const available = faceUpBondSymbols(player, state.cards);
  return def.symbols.every((symbol) => available.has(symbol));
}

export function rangeValues(range: string): number[] {
  if (!range || range === "-" || range === "–") return [];
  if (range.includes("-")) {
    const [a, b] = range.split("-").map((n) => Number(n));
    const values = [];
    for (let n = a; n <= b; n += 1) values.push(n);
    return values;
  }
  return [Number(range)];
}

export function attackDistance(attackerArea: Area, defenderArea: Area): number {
  if (attackerArea === "front" && defenderArea === "front") return 1;
  if (attackerArea === "front" && defenderArea === "back") return 2;
  if (attackerArea === "back" && defenderArea === "front") return 2;
  return 3;
}

export function canAttackTarget(state: GameState, attacker: Unit, defender: Unit): boolean {
  const def = unitDef(state, attacker);
  const ranges = rangeValues(def.range);
  if (ranges.length === 0) return false;
  return ranges.includes(attackDistance(attacker.area, defender.area));
}

export function moveUnit(player: PlayerState, unit: Unit): void {
  if (unit.area === "front") {
    player.front = player.front.filter((u) => u.instanceId !== unit.instanceId);
    unit.area = "back";
    player.back.push(unit);
  } else {
    player.back = player.back.filter((u) => u.instanceId !== unit.instanceId);
    unit.area = "front";
    player.front.push(unit);
  }
}

export function forcedMarch(state: GameState, player: PlayerState): void {
  if (player.front.length === 0 && player.back.length > 0) {
    for (const unit of player.back) unit.area = "front";
    player.front = player.back;
    player.back = [];
    log(state, `Player ${player.id + 1} performed a forced march.`);
  }
}
