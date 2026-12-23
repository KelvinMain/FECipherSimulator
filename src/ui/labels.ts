import { allUnits, unitDef } from "../engine/helpers";
import type { CardInstance, GameAction, GameState } from "../engine/types";

function findHandCard(state: GameState, instanceId: string): { card: CardInstance; playerId: 0 | 1 } | null {
  for (const playerId of [0, 1] as const) {
    const card = state.players[playerId].hand.find((item) => item.instanceId === instanceId);
    if (card) return { card, playerId };
  }
  return null;
}

function cardLabel(state: GameState, instanceId: string, playerId: 0 | 1 = state.activePlayer): string {
  const preferred = state.players[playerId].hand.find((item) => item.instanceId === instanceId);
  const found = preferred ? { card: preferred, playerId } : findHandCard(state, instanceId);
  if (!found) return "";
  const name = state.cards[found.card.cardId].cardName;
  const copies = state.players[found.playerId].hand.filter((item) => state.cards[item.cardId].cardName === name);
  if (copies.length < 2) return name;
  const index = copies.findIndex((item) => item.instanceId === instanceId) + 1;
  return `${name} (${index})`;
}

export function actionLabel(state: GameState, action: GameAction): string {
  if (action.type === "bond") return `Bond ${cardLabel(state, action.instanceId)}`;
  if (action.type === "deploy") return `Deploy ${cardLabel(state, action.instanceId)} ${action.area}`;
  if (action.type === "classChange" || action.type === "levelUp") {
    return `${action.type === "classChange" ? "Class change" : "Level up"} ${cardLabel(state, action.instanceId)}`;
  }
  if (action.type === "attack") {
    const attacker = allUnits(state.players[state.activePlayer]).find((unit) => unit.instanceId === action.attackerId);
    const defender = allUnits(state.players[state.activePlayer === 0 ? 1 : 0]).find((unit) => unit.instanceId === action.defenderId);
    return `Attack ${defender ? unitDef(state, defender).cardName : ""} with ${attacker ? unitDef(state, attacker).name : ""}`;
  }
  if (action.type === "move") {
    const unit = allUnits(state.players[state.activePlayer]).find((item) => item.instanceId === action.unitId);
    return `Move ${unit ? unitDef(state, unit).cardName : ""}`;
  }
  if (action.type === "activateSkill") {
    const unit = allUnits(state.players[state.activePlayer]).find((item) => item.instanceId === action.unitId);
    return `Skill: ${unit ? unitDef(state, unit).skills[action.skillIndex]?.split(" ACT")[0] : ""}`;
  }
  if (action.type === "critical") return action.instanceId ? `Critical with ${cardLabel(state, action.instanceId)}` : "No critical";
  if (action.type === "evade") return action.instanceId ? `Evade with ${cardLabel(state, action.instanceId, state.activePlayer === 0 ? 1 : 0)}` : "No evade";
  if (action.type === "mulligan") return action.redraw ? "Mulligan" : "Keep hand";
  if (action.type === "chooseFirst") return action.player === 0 ? "You go first" : "AI goes first";
  if (action.type === "skipBond") return "Skip bond";
  if (action.type === "endDeployment") return "End deployment";
  if (action.type === "endAction") return "End action";
  if (action.type === "confirmCombat") return "Continue";
  if (action.type === "chooseSkill") return "Choose target";
  if (action.type === "chooseOrb") return "Choose orb";
  if (action.type === "cancelSkill") return "Cancel skill";
  if (action.type === "acceptOptionalSkill") return "Use skill";
  if (action.type === "declineOptionalSkill") return "Skip skill";
  if (action.type === "chooseSupport") return action.targetId ? "Choose support target" : "Skip support";
  return "Action";
}

export function hudTurnLabel(state: GameState, acting: 0 | 1): string {
  if (acting !== 0) return "AI turn";
  if (
    state.phase === "setup" ||
    state.phase === "mulligan" ||
    state.pendingChoice?.type === "skill" ||
    state.pendingChoice?.type === "optionalSkill" ||
    state.pendingChoice?.type === "orb" ||
    state.pendingChoice?.type === "support" ||
    state.combat?.step === "critical" ||
    state.combat?.step === "evade" ||
    state.combat?.step === "result"
  ) {
    return "Your choice";
  }
  return "Your turn";
}
