import {
  allUnits,
  canPayDeploy,
  cloneState,
  drawCards,
  findUnit,
  forcedMarch,
  log,
  moveUnit,
  opponent,
  refreshDeckIfNeeded,
  sharesUnitName,
  takeFromHand,
  topCard,
  unitDef,
} from "./helpers";
import { mulberry32, shuffle } from "./rng";
import {
  activateSkill,
  applySkillChoice,
  applySupportChoice,
  beginSupportResolution,
  canActivateSkill,
  canUnitAttack,
  clearCombatBuffs,
  clearTurnBuffs,
  queueEndCombatSupport,
  resolveAutoSkills,
  resolveOptionalSkill,
  sameName,
  skillChoiceOptions,
  supportChoiceOptions,
  supportFails,
  supportPreventsCritical,
  unitAttackValue,
} from "../skills/runtime";
import type {
  CardDef,
  CardInstance,
  CombatResult,
  GameAction,
  GameState,
  PlayerId,
  PlayerState,
  Unit,
} from "./types";

export interface DeckInput {
  mainCharacterId: string;
  cardIds: string[];
}

export interface CreateGameInput {
  cards: Record<string, CardDef>;
  decks: [DeckInput, DeckInput];
  seed?: number;
}

function makePlayer(id: PlayerId): PlayerState {
  return {
    id,
    deck: [],
    hand: [],
    bonds: [],
    front: [],
    back: [],
    retreat: [],
    orbs: [],
    support: null,
    mainCharacterId: null,
    mulliganUsed: false,
    bondPlayed: false,
    deploymentSpent: 0,
  };
}

function instantiate(state: GameState, cardId: string): CardInstance {
  return { instanceId: `c${state.nextInstance++}`, cardId };
}

export function createGame(input: CreateGameInput): GameState {
  const rand = mulberry32(input.seed ?? Date.now());
  const state: GameState = {
    cards: input.cards,
    players: [makePlayer(0), makePlayer(1)],
    activePlayer: 0,
    firstPlayer: 0,
    turn: 1,
    phase: "setup",
    combat: null,
    winner: null,
    log: [],
    pendingChoice: null,
    nextInstance: 1,
  };

  input.decks.forEach((deck, index) => {
    const player = state.players[index as PlayerId];
    const mc = input.cards[deck.mainCharacterId];
    if (!mc || mc.cost !== 1) throw new Error("Main Character must be a cost 1 card.");
    const pool = [...deck.cardIds];
    const mcIndex = pool.indexOf(deck.mainCharacterId);
    if (mcIndex < 0) throw new Error("Main Character must be in the deck.");
    pool.splice(mcIndex, 1);
    player.deck = shuffle(pool.map((id) => instantiate(state, id)), rand);
    const mcCard = instantiate(state, deck.mainCharacterId);
    const unit: Unit = {
      instanceId: `u${state.nextInstance++}`,
      stack: [mcCard],
      area: "front",
      tapped: false,
      isMainCharacter: true,
    };
    player.front.push(unit);
    player.mainCharacterId = unit.instanceId;
  });

  return state;
}

function beginMatch(state: GameState): void {
  for (const player of state.players) {
    drawCards(state, player, 6);
  }
  state.phase = "mulligan";
  state.pendingChoice = { type: "mulligan", player: 0 };
}

function finishSetup(state: GameState): void {
  for (const player of state.players) {
    for (let i = 0; i < 5; i += 1) {
      refreshDeckIfNeeded(state, player);
      const card = player.deck.shift();
      if (card) player.orbs.push(card);
    }
  }
  state.phase = "beginning";
  state.pendingChoice = null;
  startBeginning(state);
}

function startBeginning(state: GameState): void {
  const player = state.players[state.activePlayer];
  for (const unit of allUnits(player)) {
    unit.tapped = false;
    unit.usedSkills = [];
  }
  player.bondPlayed = false;
  player.deploymentSpent = 0;
  const firstTurn = state.turn === 1 && state.activePlayer === state.firstPlayer;
  state.phase = "bond";
  log(state, `Player ${player.id + 1} beginning phase.`);
  resolveAutoSkills(state, "turnStart");
  if (!firstTurn) drawCards(state, player, 1);
}

function checkWinner(state: GameState): void {
  if (state.winner !== null) state.phase = "gameover";
}

function mayDeployDuplicateName(def: { skills: string[] }): boolean {
  return def.skills.some((skill) => /deploy this card even if you already have an allied/i.test(skill));
}

function finishDeclaredAttack(state: GameState, attackerId: string, defenderId: string): void {
  const attackerFound = findUnit(state, attackerId);
  const redirectedId = state.redirectAttackTo ?? defenderId;
  state.redirectAttackTo = undefined;
  state.pendingAttack = undefined;
  const defenderFound = findUnit(state, redirectedId) ?? findUnit(state, defenderId);
  if (!attackerFound || !defenderFound) return;
  startCombat(state, attackerFound.unit, defenderFound.unit);
  beginSupportResolution(state);
  if (!state.pendingChoice) {
    if (state.combat) state.combat.supportReady = true;
    resolveAutoSkills(state, "attackStart", { unitId: attackerFound.unit.instanceId });
  }
}

function resumePendingAttack(state: GameState): void {
  if (state.pendingChoice || !state.pendingAttack || state.combat) return;
  const pending = state.pendingAttack;
  finishDeclaredAttack(state, pending.attackerId, pending.defenderId);
}

function startCombat(state: GameState, attacker: Unit, defender: Unit): void {
  attacker.tapped = true;
  const atkPlayer = state.players[state.activePlayer];
  const defPlayer = state.players[opponent(state.activePlayer)];
  const takeSupport = (player: PlayerState, unit: Unit) => {
    refreshDeckIfNeeded(state, player);
    const card = player.deck.shift() ?? null;
    if (!card) return { card: null, failed: true };
    const def = state.cards[card.cardId];
    const annaSupport = unitDef(state, unit).skills.some((skill) => /"Anna" cards will successfully support this unit/i.test(skill)) && def.name === "Anna";
    const failed = (sameName(state, unit, def) && !annaSupport) || supportFails(state, unit, def);
    if (failed) {
      player.retreat.push(card);
      log(state, `${def.cardName} failed to support.`);
      return { card, failed: true };
    }
    player.support = card;
    return { card, failed: false };
  };
  state.combat = {
    attackerId: attacker.instanceId,
    defenderId: defender.instanceId,
    attackerSupport: takeSupport(atkPlayer, attacker),
    defenderSupport: takeSupport(defPlayer, defender),
    critical: false,
    evaded: false,
    step: "critical",
  };
  log(state, `${unitDef(state, attacker).cardName} attacks ${unitDef(state, defender).cardName}.`);
}

function critOptions(state: GameState, unit: Unit, player: PlayerState): string[] {
  return player.hand.filter((card) => sameName(state, unit, state.cards[card.cardId])).map((card) => card.instanceId);
}

function combatSnapshot(state: GameState): CombatResult {
  const combat = state.combat!;
  const attacker = findUnit(state, combat.attackerId)!.unit;
  const defender = findUnit(state, combat.defenderId)!.unit;
  const atkSupport = combat.attackerSupport.card ? state.cards[combat.attackerSupport.card.cardId] : null;
  const defSupport = combat.defenderSupport.card ? state.cards[combat.defenderSupport.card.cardId] : null;
  const atk = unitAttackValue(state, attacker, "attacking", defender, atkSupport, combat.attackerSupport.failed, combat.critical);
  const def = unitAttackValue(state, defender, "defending", attacker, defSupport, combat.defenderSupport.failed, false);
  return {
    attackerName: unitDef(state, attacker).cardName,
    defenderName: unitDef(state, defender).cardName,
    attackTotal: atk.total,
    defenseTotal: def.total,
    attackParts: atk.parts,
    defenseParts: def.parts,
    attackerSupportName: atkSupport?.cardName ?? null,
    defenderSupportName: defSupport?.cardName ?? null,
    attackerSupportFailed: combat.attackerSupport.failed,
    defenderSupportFailed: combat.defenderSupport.failed,
    critical: combat.critical,
    evaded: combat.evaded,
    outcome: "",
  };
}

function enterCombatResult(state: GameState): void {
  const combat = state.combat;
  if (!combat) return;
  const snapshot = combatSnapshot(state);
  const attacker = findUnit(state, combat.attackerId)!.unit;
  const defender = findUnit(state, combat.defenderId)!.unit;
  const defPlayer = state.players[opponent(state.activePlayer)];
  const carnageSkill = unitDef(state, defender).skills.find((skill) => /Carnage Form/i.test(skill));
  const carnage = Boolean(carnageSkill);
  const namedGuard = carnageSkill?.match(/"([^"]+)"/)?.[1];
  const protectedByCarnage =
    carnage &&
    namedGuard &&
    allUnits(defPlayer).some(
      (ally) => ally.area === defender.area && unitDef(state, ally).name === namedGuard,
    );
  if (combat.evaded) snapshot.outcome = `${snapshot.defenderName} evaded.`;
  else if (protectedByCarnage) snapshot.outcome = `${snapshot.defenderName} was protected by Carnage Form.`;
  else if (
    unitDef(state, defender).skills.some((skill) => /cannot be destroyed by an attack from an enemy with a Deployment Cost of 2 or less/i.test(skill))
    && unitDef(state, attacker).cost <= 2
    && snapshot.attackTotal >= snapshot.defenseTotal
  ) snapshot.outcome = `${snapshot.defenderName} cannot be destroyed.`;
  else if (snapshot.attackTotal >= snapshot.defenseTotal) {
    snapshot.outcome = defender.isMainCharacter
      ? `${snapshot.defenderName} was defeated. An orb will break.`
      : `${snapshot.defenderName} was destroyed.`;
  } else {
    snapshot.outcome = `${snapshot.attackerName} failed to defeat ${snapshot.defenderName}.`;
  }
  combat.result = snapshot;
  combat.step = "result";
}

function finishResolvedCombat(state: GameState): void {
  const combat = state.combat;
  if (!combat) return;
  if (queueEndCombatSupport(state)) return;
  const attacker = findUnit(state, combat.attackerId);
  const atkPlayer = state.players[state.activePlayer];
  const defPlayer = state.players[opponent(state.activePlayer)];
  if (atkPlayer.support && !combat.attackerSupportDeployed) {
    const supportToBond = attacker
      ? unitDef(state, attacker.unit).skills.some((skill) => /support is successful, you may place that Support card in your Bond Area|place that Support card in your Bond Area instead/i.test(skill))
        && !combat.attackerSupport.failed
        && state.activePlayer === atkPlayer.id
      : false;
    if (supportToBond) atkPlayer.bonds.push({ ...atkPlayer.support, faceUp: true });
    else atkPlayer.retreat.push(atkPlayer.support);
    atkPlayer.support = null;
  }
  if (defPlayer.support && !combat.defenderSupportDeployed) {
    defPlayer.retreat.push(defPlayer.support);
    defPlayer.support = null;
  }
  if (attacker) resolveAutoSkills(state, "attackEnd", { unitId: attacker.unit.instanceId });
  clearCombatBuffs(state);
  state.combat = null;
  checkWinner(state);
}

function resolveCombat(state: GameState): void {
  const combat = state.combat;
  if (!combat) return;
  if (combat.battleResolved) {
    finishResolvedCombat(state);
    return;
  }
  const attackerFound = findUnit(state, combat.attackerId);
  const defenderFound = findUnit(state, combat.defenderId);
  if (!attackerFound || !defenderFound) {
    combat.battleResolved = true;
    finishResolvedCombat(state);
    return;
  }
  const attacker = attackerFound.unit;
  const defender = defenderFound.unit;
  const atkPlayer = state.players[state.activePlayer];
  const defPlayer = state.players[opponent(state.activePlayer)];
  const atkSupport = combat.attackerSupport.card ? state.cards[combat.attackerSupport.card.cardId] : null;
  const defSupport = combat.defenderSupport.card ? state.cards[combat.defenderSupport.card.cardId] : null;
  const atk = unitAttackValue(state, attacker, "attacking", defender, atkSupport, combat.attackerSupport.failed, combat.critical);
  const def = unitAttackValue(state, defender, "defending", attacker, defSupport, combat.defenderSupport.failed, false);

  const carnageSkill = unitDef(state, defender).skills.find((skill) => /Carnage Form/i.test(skill));
  const carnage = Boolean(carnageSkill);
  const namedGuard = carnageSkill?.match(/"([^"]+)"/)?.[1];
  const protectedByCarnage =
    carnage &&
    namedGuard &&
    allUnits(defPlayer).some(
      (ally) => ally.area === defender.area && unitDef(state, ally).name === namedGuard,
    );
  const mantle = unitDef(state, defender).skills.some((skill) => /cannot be destroyed by an attack from an enemy with a Deployment Cost of 2 or less/i.test(skill))
    && unitDef(state, attacker).cost <= 2;
  const cannotBeDestroyed = Boolean(protectedByCarnage || mantle);

  if (!combat.evaded && atk.total >= def.total && !cannotBeDestroyed) {
    if (defender.isMainCharacter) {
      if (defPlayer.orbs.length === 0) {
        state.winner = atkPlayer.id;
        log(state, `Player ${atkPlayer.id + 1} wins.`);
      } else {
        const hits = Math.min(atk.mods.orbDamage, defPlayer.orbs.length);
        const actual = atk.mods.orbDamage === 2 && defPlayer.orbs.length === 1 ? 1 : hits;
        state.pendingChoice = {
          type: "orb",
          player: defPlayer.id,
          count: actual,
          reason: "break",
          prompt: actual === 1 ? "Choose 1 orb to take." : `Choose ${actual} orbs to take.`,
        };
        log(state, `${unitDef(state, defender).cardName} was defeated. Choose an orb to break.`);
      }
    } else {
      const owner = defPlayer;
      resolveAutoSkills(state, "destroyedSelf", { unitId: defender.instanceId });
      owner.front = owner.front.filter((u) => u.instanceId !== defender.instanceId);
      owner.back = owner.back.filter((u) => u.instanceId !== defender.instanceId);
      const toBond = unitDef(state, defender).skills.some((skill) => /play (?:him|this unit) in your Bond Area instead/i.test(skill));
      const attackerToOppBond = unitDef(state, attacker).skills.some((skill) => /play that enemy in your opponent.?s Bond Area instead/i.test(skill))
        && !defender.isMainCharacter;
      if (toBond) {
        for (const card of defender.stack) owner.bonds.push({ ...card, faceUp: true });
      } else if (attackerToOppBond) {
        for (const card of defender.stack) owner.bonds.push({ ...card, faceUp: true });
      } else {
        owner.retreat.push(...defender.stack);
      }
      log(state, `${unitDef(state, defender).cardName} was destroyed.`);
      resolveAutoSkills(state, "destroyed", { unitId: attacker.instanceId });
    }
  } else if (combat.evaded) {
    log(state, `${unitDef(state, defender).cardName} evaded.`);
  } else if (protectedByCarnage) {
    log(state, `${unitDef(state, defender).cardName} was protected by Carnage Form.`);
  } else {
    log(state, `${unitDef(state, attacker).cardName} failed to defeat ${unitDef(state, defender).cardName}.`);
  }

  combat.battleResolved = true;
  finishResolvedCombat(state);
}

function finishCombatAfterSupport(state: GameState): void {
  if (!state.combat || state.pendingChoice) return;
  resolveCombat(state);
}

function finishOrbBreak(state: GameState): void {
  checkWinner(state);
}

function requirePhase(state: GameState, phase: GameState["phase"]): void {
  if (state.phase !== phase) throw new Error(`Expected ${phase} phase.`);
}

function samtoNavarreStack(state: GameState, player: PlayerState, unit: { stack: { cardId: string }[] }, def: { skills: string[] }): boolean {
  if (allUnits(player).some((ally) => unitDef(state, ally as any).name === "Samto")) return false;
  if (unitDef(state, unit as any).name !== "Navarre") return false;
  return def.skills.some((skill) => /Class Change your allied "Navarre"|Level Up allied "Navarre"/i.test(skill));
}

function effectiveClassChangeCost(state: GameState, player: PlayerState, def: { classChangeCost: number | null; skills: string[] }): number | null {
  let cost = def.classChangeCost;
  for (const skill of def.skills) {
    const m = skill.match(/Class Change Costs? becomes (\d+)/i);
    if (!m) continue;
    const needAllies = skill.match(/(\d+) or more non-"([^"]+)" allies/i);
    if (needAllies) {
      const count = allUnits(player).filter((ally) => unitDef(state, ally).name !== needAllies[2]).length;
      if (count >= Number(needAllies[1])) cost = Number(m[1]);
    } else if (/Nohr Bond/i.test(skill) && player.bonds.some((bond) => state.cards[bond.cardId].symbols.includes("Nohr"))) {
      cost = Number(m[1]);
    } else if (/Hoshido Bond/i.test(skill) && player.bonds.some((bond) => state.cards[bond.cardId].symbols.includes("Hoshido"))) {
      cost = Number(m[1]);
    } else if (!/only comes into effect/i.test(skill)) {
      cost = Number(m[1]);
    }
  }
  return cost;
}

export function applyAction(prev: GameState, action: GameAction): GameState {
  const state = cloneState(prev);
  if (state.phase === "gameover") throw new Error("The game is over.");
  if (state.pendingChoice?.type === "skill" && action.type !== "chooseSkill" && action.type !== "cancelSkill") {
    throw new Error("Finish the current skill choice first.");
  }
  if (state.pendingChoice?.type === "optionalSkill" && action.type !== "acceptOptionalSkill" && action.type !== "declineOptionalSkill") {
    throw new Error("Choose whether to use the skill first.");
  }
  if (state.pendingChoice?.type === "orb" && action.type !== "chooseOrb") {
    throw new Error("Choose an orb first.");
  }
  if (state.pendingChoice?.type === "support" && action.type !== "chooseSupport") {
    throw new Error("Finish the current support choice first.");
  }
  if (state.combat?.step === "result" && action.type !== "confirmCombat" && action.type !== "chooseSupport") {
    throw new Error("Confirm the combat result first.");
  }

  if (action.type === "cancelSkill") {
    if (!state.skillUndo) throw new Error("No skill to cancel.");
    return state.skillUndo;
  }

  if (action.type === "chooseFirst") {
    if (state.phase !== "setup") throw new Error("First player already chosen.");
    state.firstPlayer = action.player;
    state.activePlayer = action.player;
    beginMatch(state);
    return state;
  }

  if (action.type === "mulligan") {
    requirePhase(state, "mulligan");
    const player = state.players[action.player];
    if (player.mulliganUsed) throw new Error("Mulligan already used.");
    player.mulliganUsed = true;
    if (action.redraw) {
      player.deck.push(...player.hand);
      player.hand = [];
      player.deck = shuffle(player.deck, mulberry32(state.nextInstance * 17 + action.player + 3));
      drawCards(state, player, 6);
    }
    if (state.players[0].mulliganUsed && state.players[1].mulliganUsed) finishSetup(state);
    else state.pendingChoice = { type: "mulligan", player: action.player === 0 ? 1 : 0 };
    return state;
  }

  const player = state.players[state.activePlayer];

  if (action.type === "bond") {
    requirePhase(state, "bond");
    if (player.bondPlayed) throw new Error("Already bonded this turn.");
    const bondHand = player.hand.find((c) => c.instanceId === action.instanceId);
    if (!bondHand) throw new Error("Card is not in hand.");
    const bondDef = state.cards[bondHand.cardId];
    if (bondDef.skills.some((skill) => /cannot be placed in the Bond Area|unable to be (?:played|placed) in the Bond Area/i.test(skill))) {
      throw new Error("This card cannot be placed in the Bond Area.");
    }
    const card = takeFromHand(player, action.instanceId);
    player.bonds.push({ ...card, faceUp: true });
    player.bondPlayed = true;
    state.phase = "deployment";
    log(state, `Player ${player.id + 1} bonded ${state.cards[card.cardId].cardName}.`);
    return state;
  }

  if (action.type === "skipBond") {
    requirePhase(state, "bond");
    state.phase = "deployment";
    return state;
  }

  if (action.type === "deploy") {
    requirePhase(state, "deployment");
    const card = player.hand.find((c) => c.instanceId === action.instanceId);
    if (!card) throw new Error("Card is not in hand.");
    const def = state.cards[card.cardId];
    if (!mayDeployDuplicateName(def) && allUnits(player).some((unit) => sharesUnitName(state, unit, def))) {
      throw new Error("You already control a unit with that name.");
    }
    if (def.skills.some((skill) => /only deployable if you have 5 or more cards in your Retreat Area/i.test(skill)) && player.retreat.length < 5) {
      throw new Error("This card is only deployable with 5 or more cards in Retreat.");
    }
    if (!canPayDeploy(state, player, def, def.cost)) throw new Error("Cannot pay deployment cost or symbols.");
    takeFromHand(player, action.instanceId);
    const unit: Unit = {
      instanceId: `u${state.nextInstance++}`,
      stack: [card],
      area: action.area,
      tapped: false,
      isMainCharacter: false,
    };
    player[action.area].push(unit);
    player.deploymentSpent += def.cost;
    log(state, `Player ${player.id + 1} deployed ${def.cardName}.`);
    resolveAutoSkills(state, "deploy", { unitId: unit.instanceId });
    resolveAutoSkills(state, "allyDeployed", { unitId: unit.instanceId });
    return state;
  }

  if (action.type === "classChange" || action.type === "levelUp") {
    requirePhase(state, "deployment");
    const card = player.hand.find((c) => c.instanceId === action.instanceId);
    if (!card) throw new Error("Card is not in hand.");
    const def = state.cards[card.cardId];
    const unit = allUnits(player).find((u) => u.instanceId === action.unitId);
    if (!unit) throw new Error("Unit not found.");
    if (!sharesUnitName(state, unit, def) && !samtoNavarreStack(state, player, unit, def)) throw new Error("Level up requires the same unit name.");
    let cost = action.type === "classChange" ? effectiveClassChangeCost(state, player, def) : def.cost;
    if (cost == null) throw new Error("This card has no class change cost.");
    if (action.type === "classChange" && effectiveClassChangeCost(state, player, def) == null) throw new Error("Not a class change card.");
    if (action.type === "levelUp" && def.classChangeCost != null) throw new Error("Use class change for this card.");
    if (!canPayDeploy(state, player, def, cost)) throw new Error("Cannot pay cost or symbols.");
    takeFromHand(player, action.instanceId);
    unit.stack.push(card);
    player.deploymentSpent += cost;
    if (action.type === "classChange") {
      drawCards(state, player, 1);
      log(state, `${def.cardName} class changed.`);
      resolveAutoSkills(state, "classChanged", { unitId: unit.instanceId });
    } else {
      log(state, `${def.cardName} leveled up.`);
      resolveAutoSkills(state, "leveledUp", { unitId: unit.instanceId });
      resolveAutoSkills(state, "allyLeveledUp", { unitId: unit.instanceId });
    }
    return state;
  }

  if (action.type === "endDeployment") {
    requirePhase(state, "deployment");
    state.phase = "action";
    return state;
  }

  if (action.type === "move") {
    requirePhase(state, "action");
    const unit = allUnits(player).find((u) => u.instanceId === action.unitId);
    if (!unit) throw new Error("Unit not found.");
    if (unit.tapped) throw new Error("Unit is tapped.");
    moveUnit(player, unit);
    unit.tapped = true;
    unit.movedThisTurn = true;
    log(state, `${unitDef(state, unit).cardName} moved.`);
    resolveAutoSkills(state, "moved", { unitId: unit.instanceId });
    return state;
  }

  if (action.type === "attack") {
    requirePhase(state, "action");
    if (state.turn === 1 && state.activePlayer === state.firstPlayer) {
      throw new Error("The first player cannot attack on turn 1.");
    }
    const attacker = allUnits(player).find((u) => u.instanceId === action.attackerId);
    const defenderFound = findUnit(state, action.defenderId);
    if (!attacker || !defenderFound || defenderFound.player.id === player.id) throw new Error("Invalid attack.");
    if (attacker.tapped) throw new Error("Attacker is tapped.");
    if (!canUnitAttack(state, attacker, defenderFound.unit)) throw new Error("Target is out of range.");
    attacker.attackedThisTurn = true;
    const defendingPlayer = defenderFound.player;
    if (defenderFound.unit.isMainCharacter) {
      const flora = defendingPlayer.hand.find((card) => state.cards[card.cardId].skills.some((skill) => /That was close/i.test(skill)));
      const hasNohrBond = defendingPlayer.bonds.some((bond) => state.cards[bond.cardId].symbols.includes("Nohr"));
      const faceUp = defendingPlayer.bonds.filter((bond) => bond.faceUp);
      if (flora && hasNohrBond && faceUp.length >= 2) {
        faceUp[0].faceUp = false;
        faceUp[1].faceUp = false;
        defendingPlayer.hand = defendingPlayer.hand.filter((card) => card.instanceId !== flora.instanceId);
        const floraUnit = {
          instanceId: `u${state.nextInstance++}`,
          stack: [flora],
          area: "front" as const,
          tapped: false,
          isMainCharacter: false,
          deployedByThatWasClose: true,
        };
        defendingPlayer.front.push(floraUnit);
        log(state, `${state.cards[flora.cardId].cardName} deployed with That was close!`);
        resolveAutoSkills(state, "deploy", { unitId: floraUnit.instanceId, thatWasClose: true });
      }
    }
    resolveAutoSkills(state, "allyAttacked", { unitId: defenderFound.unit.instanceId });
    if (state.pendingChoice) {
      state.pendingAttack = { attackerId: attacker.instanceId, defenderId: defenderFound.unit.instanceId };
      return state;
    }
    finishDeclaredAttack(state, attacker.instanceId, defenderFound.unit.instanceId);
    return state;
  }

  if (action.type === "critical") {
    if (!state.combat || state.combat.step !== "critical") throw new Error("Not in critical step.");
    const attacker = findUnit(state, state.combat.attackerId)!.unit;
    if (action.instanceId) {
      if (supportPreventsCritical(state)) throw new Error("This attack cannot perform a Critical Hit.");
      const card = takeFromHand(player, action.instanceId);
      if (!sameName(state, attacker, state.cards[card.cardId])) throw new Error("Critical requires the same unit name.");
      player.retreat.push(card);
      state.combat.critical = true;
      log(state, `${unitDef(state, attacker).cardName} declared a critical.`);
      resolveAutoSkills(state, "critical", { unitId: attacker.instanceId });
    }
    const defender = findUnit(state, state.combat.defenderId)!.unit;
    const atkSupport = state.combat.attackerSupport.card ? state.cards[state.combat.attackerSupport.card.cardId] : null;
    const defSupport = state.combat.defenderSupport.card ? state.cards[state.combat.defenderSupport.card.cardId] : null;
    const atk = unitAttackValue(state, attacker, "attacking", defender, atkSupport, state.combat.attackerSupport.failed, state.combat.critical);
    const def = unitAttackValue(state, defender, "defending", attacker, defSupport, state.combat.defenderSupport.failed, false);
    if (atk.total >= def.total && !atk.mods.cannotEvade && !attacker.cannotEvade) {
      state.combat.step = "evade";
    } else {
      enterCombatResult(state);
    }
    return state;
  }

  if (action.type === "evade") {
    if (!state.combat || state.combat.step !== "evade") throw new Error("Not in evade step.");
    const defender = findUnit(state, state.combat.defenderId)!.unit;
    const defPlayer = state.players[opponent(state.activePlayer)];
    if (action.instanceId) {
      const index = defPlayer.hand.findIndex((card) => card.instanceId === action.instanceId);
      if (index < 0) throw new Error("Evade card is not in hand.");
      const card = defPlayer.hand[index];
      if (!sameName(state, defender, state.cards[card.cardId])) throw new Error("Evade requires the same unit name.");
      defPlayer.hand.splice(index, 1);
      defPlayer.retreat.push(card);
      state.combat.evaded = true;
      resolveAutoSkills(state, "evade", { unitId: defender.instanceId });
    }
    enterCombatResult(state);
    return state;
  }

  if (action.type === "confirmCombat") {
    if (!state.combat || state.combat.step !== "result") throw new Error("No combat result to confirm.");
    resolveCombat(state);
    return state;
  }

  if (action.type === "chooseSupport") {
    applySupportChoice(state, action.targetId);
    if (!state.pendingChoice && state.combat && !state.combat.supportReady) {
      state.combat.supportReady = true;
      resolveAutoSkills(state, "attackStart", { unitId: state.combat.attackerId });
    } else if (!state.pendingChoice && state.combat?.step === "result") {
      finishCombatAfterSupport(state);
    }
    return state;
  }

  if (action.type === "activateSkill") {
    const undo = cloneState(state);
    undo.skillUndo = null;
    activateSkill(state, action.unitId, action.skillIndex);
    if (state.pendingChoice?.type === "skill") state.skillUndo = undo;
    return state;
  }

  if (action.type === "chooseOrb") {
    const pending = state.pendingChoice;
    if (!pending || pending.type !== "orb") throw new Error("No orb choice is pending.");
    const player = state.players[pending.player];
    const index = player.orbs.findIndex((orb) => orb.instanceId === action.instanceId);
    if (index < 0) throw new Error("That orb is not available.");
    const [orb] = player.orbs.splice(index, 1);
    player.hand.push(orb);
    log(state, `Player ${player.id + 1} took ${state.cards[orb.cardId].cardName} from their orbs.`);
    if (pending.count > 1 && player.orbs.length > 0) {
      state.pendingChoice = { ...pending, count: pending.count - 1, prompt: "Choose 1 orb to take." };
      return state;
    }
    state.pendingChoice = null;
    finishOrbBreak(state);
    return state;
  }

  if (action.type === "chooseSkill") {
    applySkillChoice(state, action.targetId);
    resumePendingAttack(state);
    return state;
  }

  if (action.type === "acceptOptionalSkill" || action.type === "declineOptionalSkill") {
    const undo = cloneState(state);
    undo.skillUndo = null;
    resolveOptionalSkill(state, action.type === "acceptOptionalSkill");
    if (state.pendingChoice?.type === "skill") state.skillUndo = undo;
    resumePendingAttack(state);
    return state;
  }

  if (action.type === "endAction") {
    requirePhase(state, "action");
    if (state.combat) throw new Error("Finish combat first.");
    state.phase = "end";
    const next = opponent(state.activePlayer);
    forcedMarch(state, state.players[next]);
    if (state.activePlayer === state.firstPlayer) {
      // turn number stays until first player cycle completes? keep simple: increment after player 1-equivalent
    }
    resolveAutoSkills(state, "turnEnd");
    clearTurnBuffs(state, state.activePlayer);
    if (next === state.firstPlayer) state.turn += 1;
    state.activePlayer = next;
    startBeginning(state);
    return state;
  }

  throw new Error("Unknown action.");
}

export function getLegalActions(state: GameState): GameAction[] {
  if (state.phase === "gameover") return [];
  if (state.phase === "setup") return [{ type: "chooseFirst", player: 0 }, { type: "chooseFirst", player: 1 }];
  if (state.phase === "mulligan") {
    const player = state.pendingChoice?.type === "mulligan" ? state.pendingChoice.player : 0;
    return [
      { type: "mulligan", player, redraw: false },
      { type: "mulligan", player, redraw: true },
    ];
  }
  if (state.pendingChoice?.type === "orb") {
    return state.players[state.pendingChoice.player].orbs.map((orb) => ({
      type: "chooseOrb" as const,
      instanceId: orb.instanceId,
    }));
  }
  if (state.pendingChoice?.type === "optionalSkill") {
    return [{ type: "acceptOptionalSkill" }, { type: "declineOptionalSkill" }];
  }
  if (state.pendingChoice?.type === "skill") {
    const pending = state.pendingChoice;
    const found = findUnit(state, pending.unitId);
    if (!found) return [];
    const need = pending.needs[pending.step];
    return [
      ...skillChoiceOptions(state, found.unit, need, pending.chosen.flat()).map((targetId) => ({
        type: "chooseSkill" as const,
        targetId,
      })),
      { type: "cancelSkill" as const },
    ];
  }
  if (state.pendingChoice?.type === "support") {
    const pending = state.pendingChoice;
    return [
      ...supportChoiceOptions(state, pending).map((targetId) => ({ type: "chooseSupport" as const, targetId })),
      ...(pending.optional ? [{ type: "chooseSupport" as const, targetId: null }] : []),
    ];
  }
  if (state.combat?.step === "critical") {
    const attacker = findUnit(state, state.combat.attackerId)!.unit;
    const options = supportPreventsCritical(state) ? [] : critOptions(state, attacker, state.players[state.activePlayer]);
    return [{ type: "critical", instanceId: null }, ...options.map((instanceId) => ({ type: "critical" as const, instanceId }))];
  }
  if (state.combat?.step === "evade") {
    const defender = findUnit(state, state.combat.defenderId)!.unit;
    const defPlayer = state.players[opponent(state.activePlayer)];
    const options = defPlayer.hand.filter((card) => sameName(state, defender, state.cards[card.cardId]));
    return [{ type: "evade", instanceId: null }, ...options.map((card) => ({ type: "evade" as const, instanceId: card.instanceId }))];
  }
  if (state.combat?.step === "result") return [{ type: "confirmCombat" }];

  const player = state.players[state.activePlayer];
  const actions: GameAction[] = [];
  if (state.phase === "bond") {
    actions.push({ type: "skipBond" });
    for (const card of player.hand) {
      const def = state.cards[card.cardId];
      if (def.skills.some((skill) => /cannot be placed in the Bond Area|unable to be (?:played|placed) in the Bond Area/i.test(skill))) continue;
      actions.push({ type: "bond", instanceId: card.instanceId });
    }
  }
  if (state.phase === "deployment") {
    actions.push({ type: "endDeployment" });
    for (const card of player.hand) {
      const def = state.cards[card.cardId];
      const retreatOk = !def.skills.some((skill) => /only deployable if you have 5 or more cards in your Retreat Area/i.test(skill)) || player.retreat.length >= 5;
      if (retreatOk && (mayDeployDuplicateName(def) || !allUnits(player).some((unit) => sharesUnitName(state, unit, def))) && canPayDeploy(state, player, def, def.cost)) {
        actions.push({ type: "deploy", instanceId: card.instanceId, area: "front" });
        actions.push({ type: "deploy", instanceId: card.instanceId, area: "back" });
      }
      for (const unit of allUnits(player)) {
        if (!sharesUnitName(state, unit, def) && !samtoNavarreStack(state, player, unit, def)) continue;
        const ccCost = effectiveClassChangeCost(state, player, def);
        if (ccCost != null) {
          if (canPayDeploy(state, player, def, ccCost)) {
            actions.push({ type: "classChange", instanceId: card.instanceId, unitId: unit.instanceId });
          }
        } else if (canPayDeploy(state, player, def, def.cost)) {
          actions.push({ type: "levelUp", instanceId: card.instanceId, unitId: unit.instanceId });
        }
      }
    }
  }
  if (state.phase === "action") {
    actions.push({ type: "endAction" });
    const firstTurnLock = state.turn === 1 && state.activePlayer === state.firstPlayer;
    for (const unit of allUnits(player)) {
      if (!unit.tapped) actions.push({ type: "move", unitId: unit.instanceId });
      if (!unit.tapped && !firstTurnLock) {
        for (const enemy of allUnits(state.players[opponent(player.id)])) {
          if (canUnitAttack(state, unit, enemy)) {
            actions.push({ type: "attack", attackerId: unit.instanceId, defenderId: enemy.instanceId });
          }
        }
      }
      unitDef(state, unit).skills.forEach((_skill, skillIndex) => {
        if (canActivateSkill(state, unit, skillIndex)) {
          actions.push({ type: "activateSkill", unitId: unit.instanceId, skillIndex });
        }
      });
    }
  }
  return actions;
}

export function combatPreview(state: GameState): CombatResult | null {
  if (!state.combat) return null;
  if (state.combat.result) return state.combat.result;
  return combatSnapshot(state);
}

export function inspectCard(state: GameState, cardId: string): CardDef {
  return state.cards[cardId];
}

export { topCard };
