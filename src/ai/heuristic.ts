import { getLegalActions } from "../engine/game";
import { allUnits, unitDef } from "../engine/helpers";
import { canUnitAttack, unitAttackValue } from "../skills/runtime";
import type { GameAction, GameState, PlayerId } from "../engine/types";

export function actingPlayer(state: GameState): PlayerId {
  if (state.phase === "mulligan" && state.pendingChoice?.type === "mulligan") {
    return state.pendingChoice.player;
  }
  if (state.combat?.step === "evade") {
    return state.activePlayer === 0 ? 1 : 0;
  }
  if (state.combat?.step === "result") return 0;
  if (state.pendingChoice?.type === "skill") return state.pendingChoice.player;
  if (state.pendingChoice?.type === "optionalSkill") return state.pendingChoice.player;
  if (state.pendingChoice?.type === "orb") return state.pendingChoice.player;
  if (state.pendingChoice?.type === "support") return state.pendingChoice.player;
  return state.activePlayer;
}

function scoreAction(state: GameState, action: GameAction, playerId: PlayerId): number {
  const player = state.players[playerId];
  const enemy = state.players[playerId === 0 ? 1 : 0];

  if (action.type === "chooseFirst") return action.player === playerId ? 2 : 1;
  if (action.type === "mulligan") {
    const cheap = player.hand.filter((card) => state.cards[card.cardId].cost <= 2).length;
    return action.redraw ? (cheap <= 1 ? 5 : 0) : cheap >= 2 ? 5 : 1;
  }
  if (action.type === "bond") {
    const def = state.cards[player.hand.find((card) => card.instanceId === action.instanceId)!.cardId];
    const needed = new Set(allUnits(player).flatMap((unit) => unitDef(state, unit).symbols));
    for (const card of player.hand) {
      for (const symbol of state.cards[card.cardId].symbols) needed.add(symbol);
    }
    const covers = def.symbols.some((symbol) => needed.has(symbol));
    return 20 + (covers ? 8 : 0) + def.cost;
  }
  if (action.type === "skipBond") return player.hand.length === 0 ? 10 : 1;
  if (action.type === "classChange") return 40;
  if (action.type === "levelUp") return 30;
  if (action.type === "deploy") {
    const def = state.cards[player.hand.find((card) => card.instanceId === action.instanceId)!.cardId];
    const areaBonus = def.range.includes("2") || def.range.includes("1-2") ? (action.area === "back" ? 4 : 0) : action.area === "front" ? 3 : 0;
    return 25 + def.cost * 3 + areaBonus;
  }
  if (action.type === "endDeployment") return 5;
  if (action.type === "activateSkill") return 14;
  if (action.type === "move") {
    const unit = allUnits(player).find((item) => item.instanceId === action.unitId)!;
    return unit.area === "back" ? 8 : 2;
  }
  if (action.type === "attack") {
    const attacker = allUnits(player).find((item) => item.instanceId === action.attackerId)!;
    const defender = allUnits(enemy).find((item) => item.instanceId === action.defenderId)!;
    const atk = unitAttackValue(state, attacker, "attacking", defender, null, true, false).total;
    const def = unitAttackValue(state, defender, "defending", attacker, null, true, false).total;
    let score = atk >= def ? 35 : 6;
    if (defender.isMainCharacter && atk >= def) score += 25;
    if (defender.isMainCharacter && enemy.orbs.length <= 1 && atk >= def) score += 40;
    if (!canUnitAttack(state, attacker, defender)) score = -100;
    return score;
  }
  if (action.type === "critical") {
    if (!state.combat) return 0;
    return action.instanceId ? 12 : 8;
  }
  if (action.type === "evade") {
    if (!state.combat) return 0;
    const attacker = allUnits(state.players[state.activePlayer]).find((item) => item.instanceId === state.combat!.attackerId)!;
    const defender = allUnits(player).find((item) => item.instanceId === state.combat!.defenderId)!;
    const atk = unitAttackValue(state, attacker, "attacking", defender, null, true, state.combat.critical).total;
    const def = unitAttackValue(state, defender, "defending", attacker, null, true, false).total;
    if (atk >= def) return action.instanceId ? 20 : 1;
    return action.instanceId ? 0 : 10;
  }
  if (action.type === "endAction") return 4;
  if (action.type === "confirmCombat") return 50;
  if (action.type === "chooseSkill") return 10;
  if (action.type === "chooseSupport") return action.targetId ? 10 : 4;
  if (action.type === "chooseOrb") return 10;
  if (action.type === "cancelSkill") return -100;
  if (action.type === "acceptOptionalSkill") return 16;
  if (action.type === "declineOptionalSkill") return 2;
  return 0;
}

export function chooseAction(state: GameState, playerId: PlayerId = actingPlayer(state)): GameAction {
  const actions = getLegalActions(state);
  if (actions.length === 0) throw new Error("No legal actions.");
  let best = actions[0];
  let bestScore = -Infinity;
  for (const action of actions) {
    const score = scoreAction(state, action, playerId);
    if (score > bestScore) {
      best = action;
      bestScore = score;
    }
  }
  return best;
}

export function playAiUntilHuman(state: GameState, human: PlayerId, apply: (state: GameState, action: GameAction) => GameState): GameState {
  let next = state;
  let guard = 0;
  while (next.phase !== "gameover" && actingPlayer(next) !== human && guard < 200) {
    next = apply(next, chooseAction(next));
    guard += 1;
  }
  return next;
}
