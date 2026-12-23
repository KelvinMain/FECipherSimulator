import { allUnits, sharesUnitName, unitDef } from "../engine/helpers";
import type { GameAction, GameState } from "../engine/types";

export type DragPayload =
  | { kind: "hand"; instanceId: string }
  | { kind: "unit"; unitId: string };

export type DropTarget =
  | { type: "bond" }
  | { type: "front" }
  | { type: "back" }
  | { type: "unit"; unitId: string }
  | { type: "enemy"; unitId: string };

export function parseDropTarget(value: string | null): DropTarget | null {
  if (!value) return null;
  if (value === "bond" || value === "front" || value === "back") return { type: value };
  if (value.startsWith("unit:")) return { type: "unit", unitId: value.slice(5) };
  if (value.startsWith("enemy:")) return { type: "enemy", unitId: value.slice(6) };
  return null;
}

export function actionForDrop(
  state: GameState,
  legal: GameAction[],
  payload: DragPayload,
  target: DropTarget,
): GameAction | null {
  if (payload.kind === "hand") {
    if (state.combat?.step === "critical" && (target.type === "unit" || target.type === "enemy")) {
      return legal.find((action) => action.type === "critical" && action.instanceId === payload.instanceId) ?? null;
    }
    if (state.combat?.step === "evade") {
      return legal.find((action) => action.type === "evade" && action.instanceId === payload.instanceId) ?? null;
    }
    if (target.type === "bond") {
      return legal.find((action) => action.type === "bond" && action.instanceId === payload.instanceId) ?? null;
    }
    if (target.type === "front" || target.type === "back") {
      return (
        legal.find(
          (action) => action.type === "deploy" && action.instanceId === payload.instanceId && action.area === target.type,
        ) ?? null
      );
    }
    if (target.type === "unit") {
      return (
        legal.find(
          (action) =>
            (action.type === "classChange" || action.type === "levelUp") &&
            action.instanceId === payload.instanceId &&
            action.unitId === target.unitId,
        ) ?? null
      );
    }
  }

  if (payload.kind === "unit") {
    if (target.type === "front" || target.type === "back") {
      return legal.find((action) => action.type === "move" && action.unitId === payload.unitId) ?? null;
    }
    if (target.type === "enemy") {
      return (
        legal.find(
          (action) => action.type === "attack" && action.attackerId === payload.unitId && action.defenderId === target.unitId,
        ) ?? null
      );
    }
  }

  return null;
}

export function dropIsUseful(state: GameState, legal: GameAction[], payload: DragPayload, target: DropTarget): boolean {
  return actionForDrop(state, legal, payload, target) !== null;
}

export function dropFailureReason(
  state: GameState,
  legal: GameAction[],
  payload: DragPayload,
  target: DropTarget,
): string | null {
  if (actionForDrop(state, legal, payload, target)) return null;
  if (payload.kind === "hand") {
    const card = state.players[state.activePlayer].hand.find((item) => item.instanceId === payload.instanceId);
    const def = card ? state.cards[card.cardId] : null;
    if (state.combat?.step === "critical") return "Drop a matching unit-name card onto your attacker to critical.";
    if (state.combat?.step === "evade") return "Drop a matching unit-name card from hand to evade.";
    if (state.phase === "bond" && target.type !== "bond") return "Drop the card onto the Bond Area.";
    if (state.phase === "deployment" && def) {
      const sameName = allUnits(state.players[state.activePlayer]).some((unit) => sharesUnitName(state, unit, def));
      if ((target.type === "front" || target.type === "back") && sameName) {
        return `${def.name} is already in play. Drop this card onto that unit to level up or class change.`;
      }
      if (target.type === "unit") return "Level up or class change needs a same-name unit and enough bonds.";
      if (target.type === "front" || target.type === "back") return "Cannot deploy that card. Check remaining cost and face-up bond symbols.";
    }
  }
  if (payload.kind === "unit") {
    if (state.turn === 1 && state.activePlayer === state.firstPlayer && target.type === "enemy") {
      return "The first player cannot attack on turn 1.";
    }
    if (target.type === "enemy") return "That enemy is out of range, or this unit is tapped.";
    if (target.type === "front" || target.type === "back") return "Drop onto the other line to move.";
  }
  return "That drop is not a legal play right now.";
}
