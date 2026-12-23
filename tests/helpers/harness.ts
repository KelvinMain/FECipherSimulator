import { applyAction, createGame, getLegalActions } from "../../src/engine/game";
import { allUnits } from "../../src/engine/helpers";
import type { CardDef, GameState, Unit } from "../../src/engine/types";
import { loadCards } from "../../src/data/load";

export const catalog = loadCards();
export const MC = "B01-003HN";
/** Generic filler unit — Blade of Light, no CONT attack bonus, freely deployable. */
export const FILL = "B01-027HN";
/** Support card guaranteed not to be a lord bond partner for Season 1 bond CONT tests. */
export const UNRELATED_SUPPORT = "B01-029N";

export function filled(cardId: string, count = 50): string[] {
  return Array.from({ length: count }, () => cardId);
}

export function started(mc: string = MC, filler: string = FILL): GameState {
  let state = createGame({
    cards: catalog,
    decks: [
      { mainCharacterId: mc, cardIds: [mc, ...filled(filler, 49)] },
      { mainCharacterId: mc, cardIds: [mc, ...filled(filler, 49)] },
    ],
    seed: 11,
  });
  state = applyAction(state, { type: "chooseFirst", player: 0 });
  state = applyAction(state, { type: "mulligan", player: 0, redraw: false });
  state = applyAction(state, { type: "mulligan", player: 1, redraw: false });
  return state;
}

export function place(state: GameState, player: 0 | 1, cardId: string, area: "front" | "back" = "front"): Unit {
  const unit: Unit = {
    instanceId: "test-" + cardId + "-" + player + "-" + state.nextInstance++,
    stack: [{ instanceId: "c-" + cardId + "-" + state.nextInstance++, cardId }],
    area,
    tapped: false,
    isMainCharacter: false,
  };
  state.players[player][area].push(unit);
  return unit;
}

/** Put a base card beneath the current top (top is stack[stack.length-1]). */
export function classChange(unit: Unit, baseId: string, state: GameState): void {
  unit.stack.unshift({ instanceId: "base-" + state.nextInstance++, cardId: baseId });
}

export function card(id: string): CardDef {
  return catalog[id];
}

export function toAction(state: GameState): GameState {
  state = applyAction(state, { type: "skipBond" });
  return applyAction(state, { type: "endDeployment" });
}

export function addBonds(state: GameState, player: 0 | 1, n: number, cardId: string = FILL): void {
  for (let i = 0; i < n; i += 1) {
    state.players[player].bonds.push({
      instanceId: "bond-" + player + "-" + state.nextInstance++,
      cardId,
      faceUp: true,
    });
  }
}

export function live(state: GameState, unit: Unit): Unit {
  return allUnits(state.players[0]).concat(allUnits(state.players[1])).find((u) => u.instanceId === unit.instanceId)!;
}

export function resolveChoices(state: GameState): GameState {
  let guard = 0;
  while (state.pendingChoice && guard++ < 40) {
    const actions = getLegalActions(state);
    const choice =
      actions.find((a) => a.type === "chooseSkill") ||
      actions.find((a) => a.type === "acceptOptionalSkill") ||
      actions.find((a) => a.type === "chooseSupport" && (a as { targetId?: string | null }).targetId != null) ||
      actions.find((a) => a.type === "chooseSupport");
    if (!choice) break;
    state = applyAction(state, choice);
  }
  return state;
}

export function resolveSkillPicking(state: GameState, preferIds: string[]): GameState {
  let guard = 0;
  while (state.pendingChoice && guard++ < 40) {
    if (state.pendingChoice.type === "optionalSkill") {
      state = applyAction(state, { type: "acceptOptionalSkill" });
      continue;
    }
    if (state.pendingChoice.type === "support") {
      const supports = getLegalActions(state).filter((a) => a.type === "chooseSupport") as Array<{ type: "chooseSupport"; targetId: string | null }>;
      let support: { type: "chooseSupport"; targetId: string | null } | undefined;
      for (const id of preferIds) {
        support = supports.find((a) => a.targetId === id);
        if (support) break;
      }
      if (!support) support = supports.find((a) => a.targetId != null) ?? supports[0];
      if (!support) break;
      state = applyAction(state, support);
      continue;
    }
    const actions = getLegalActions(state).filter((a) => a.type === "chooseSkill") as Array<{ type: "chooseSkill"; targetId: string }>;
    let choice: { type: "chooseSkill"; targetId: string } | undefined;
    for (const id of preferIds) {
      choice = actions.find((a) => a.targetId === id);
      if (choice) break;
    }
    if (!choice) choice = actions[0];
    if (!choice) break;
    state = applyAction(state, choice);
  }
  return state;
}

export function finishCombat(state: GameState): GameState {
  let guard = 0;
  while (state.combat && guard++ < 30) {
    if (state.pendingChoice) {
      state = resolveSkillPicking(state, []);
      continue;
    }
    const actions = getLegalActions(state);
    if (actions.some((a) => a.type === "critical")) state = applyAction(state, { type: "critical", instanceId: null });
    else if (actions.some((a) => a.type === "evade")) state = applyAction(state, { type: "evade", instanceId: null });
    else if (actions.some((a) => a.type === "chooseOrb")) state = applyAction(state, actions.find((a) => a.type === "chooseOrb")!);
    else if (actions.some((a) => a.type === "confirmCombat")) state = applyAction(state, { type: "confirmCombat" });
    else break;
  }
  return resolveChoices(state);
}

export function findByAffinity(affinity: string, preferPrefix = "B01"): string {
  return (
    Object.values(catalog).find((c) => c.affinities?.includes(affinity) && c.id.startsWith(preferPrefix) && c.cost <= 3)?.id ||
    Object.values(catalog).find((c) => c.affinities?.includes(affinity))?.id ||
    FILL
  );
}

export function findBySymbol(symbol: string): string {
  return Object.values(catalog).find((c) => c.symbols?.includes(symbol) && c.cost <= 3)?.id ||
    Object.values(catalog).find((c) => c.symbols?.includes(symbol))?.id ||
    FILL;
}

export function findDragonId(): string {
  return findByAffinity("Dragon");
}
export function findFlierId(): string {
  return findByAffinity("Flier");
}
export function findBeastOrArmored(): string {
  return (
    Object.values(catalog).find(
      (c) =>
        (c.affinities?.includes("Armored") || c.affinities?.includes("Beast")) &&
        !c.affinities?.includes("Flier"),
    )?.id ?? "B01-012N"
  );
}

export function queueSupport(state: GameState, player: 0 | 1, cardId: string): void {
  state.players[player].deck.unshift({
    instanceId: "supp-" + cardId + "-" + state.nextInstance++,
    cardId,
  });
}

export function putInHand(state: GameState, player: 0 | 1, cardId: string): string {
  const instanceId = "hand-" + cardId + "-" + state.nextInstance++;
  state.players[player].hand.push({ instanceId, cardId });
  return instanceId;
}

export function putInRetreat(state: GameState, player: 0 | 1, cardId: string): string {
  const instanceId = "ret-" + cardId + "-" + state.nextInstance++;
  state.players[player].retreat.push({ instanceId, cardId });
  return instanceId;
}

/** Inject a synthetic Mirage-symbol card into the live catalog for Hero Emblem tests. */
export function ensureMirageCard(state: GameState): string {
  const id = "TEST-MIRAGE-UNIT";
  if (!state.cards[id]) {
    state.cards[id] = {
      id,
      printId: id,
      name: "Mirage Test Unit",
      title: "Synthetic Mirage",
      cardName: "Mirage Test Unit: Synthetic Mirage",
      cost: 2,
      classChangeCost: null,
      symbols: ["Mirage"],
      affinities: ["Male", "Sword"],
      attack: 40,
      support: 10,
      range: "1",
      className: "Test",
      classType: "Base",
      skills: [],
      supportSkills: ["Attack Emblem SUPP Until the end of this combat, your attacking unit gains +20 attack."],
      quote: "",
      prints: [],
    };
  }
  return id;
}

export function legalBondIds(state: GameState): string[] {
  return getLegalActions(state)
    .filter((a): a is { type: "bond"; instanceId: string } => a.type === "bond")
    .map((a) => a.instanceId);
}
