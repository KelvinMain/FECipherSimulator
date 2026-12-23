export type PlayerId = 0 | 1;
export type Area = "front" | "back";
export interface CombatMods {
  attackBonus: number;
  supportBonus: number;
  orbDamage: number;
  cannotEvade: boolean;
  ignoreRange: boolean;
  rangeOverride: string | null;
}

export type Phase = "setup" | "mulligan" | "beginning" | "bond" | "deployment" | "action" | "end" | "gameover";

export interface CardDef {
  id: string;
  printId: string;
  name: string;
  title: string;
  cardName: string;
  cost: number;
  classChangeCost: number | null;
  symbols: string[];
  affinities: string[];
  attack: number;
  support: number;
  range: string;
  className: string;
  classType: string;
  skills: string[];
  supportSkills: string[];
  quote: string;
  prints: string[];
}

export interface CardInstance {
  instanceId: string;
  cardId: string;
  revealed?: boolean;
}

export interface BondCard extends CardInstance {
  faceUp: boolean;
}

export interface Unit {
  instanceId: string;
  stack: CardInstance[];
  area: Area;
  tapped: boolean;
  isMainCharacter: boolean;
  usedSkills?: number[];
  usedSkillNames?: string[];
  tempAttack?: number;
  tempAttackUntil?: "turn" | "opponent" | "combat";
  tempRange?: string | null;
  tempRangeUntil?: "turn" | "opponent" | "combat";
  cannotEvade?: boolean;
  cannotEvadeUntil?: "turn" | "opponent" | "combat";
  ignoreRange?: boolean;
  ignoreRangeFlier?: boolean;
  ignoreRangeBackLine?: boolean;
  tempAffinities?: string[];
  attackMultiplier?: number;
  grantedSkills?: string[];
  attackedThisTurn?: boolean;
  movedThisTurn?: boolean;
  deployedViaNinjutsu?: boolean;
  deployedByThatWasClose?: boolean;
  teaCostAllyIds?: string[];
}

export interface SupportState {
  card: CardInstance | null;
  failed: boolean;
}

export interface CombatState {
  attackerId: string;
  defenderId: string;
  attackerSupport: SupportState;
  defenderSupport: SupportState;
  critical: boolean;
  evaded: boolean;
  step: "support" | "critical" | "evade" | "resolve" | "result";
  result?: CombatResult;
  supportReady?: boolean;
  ninjutsuPaid?: boolean;
  attackerSupportDeployed?: boolean;
  defenderSupportDeployed?: boolean;
  ninjutsuResolved?: boolean;
  resistanceResolved?: boolean;
  mirageAttackResolved?: boolean;
  mirageDefenseResolved?: boolean;
  battleResolved?: boolean;
}

export interface CombatParts {
  base: number;
  support: number;
  bonus: number;
  temp: number;
  critical: boolean;
}

export interface CombatResult {
  attackerName: string;
  defenderName: string;
  attackTotal: number;
  defenseTotal: number;
  attackParts: CombatParts;
  defenseParts: CombatParts;
  attackerSupportName: string | null;
  defenderSupportName: string | null;
  attackerSupportFailed: boolean;
  defenderSupportFailed: boolean;
  critical: boolean;
  evaded: boolean;
  outcome: string;
}

export interface PlayerState {
  id: PlayerId;
  deck: CardInstance[];
  hand: CardInstance[];
  bonds: BondCard[];
  front: Unit[];
  back: Unit[];
  retreat: CardInstance[];
  orbs: CardInstance[];
  support: CardInstance | null;
  mainCharacterId: string | null;
  mulliganUsed: boolean;
  bondPlayed: boolean;
  deploymentSpent: number;
  armoredSkillProtect?: boolean;
}

export interface SupportJob {
  player: PlayerId;
  skill: string;
  side: "attack" | "defense";
}

export interface GameState {
  cards: Record<string, CardDef>;
  players: [PlayerState, PlayerState];
  activePlayer: PlayerId;
  firstPlayer: PlayerId;
  turn: number;
  phase: Phase;
  combat: CombatState | null;
  winner: PlayerId | null;
  log: string[];
  pendingChoice: PendingChoice | null;
  nextInstance: number;
  skillUndo?: GameState | null;
  autoQueue?: AutoTrigger[];
  supportQueue?: SupportJob[];
  autoPayload?: Record<string, unknown>;
  redirectAttackTo?: string;
  pendingAttack?: { attackerId: string; defenderId: string };
}

export interface AutoTrigger {
  unitId: string;
  skillIndex: number;
  timing: string;
  payload: Record<string, unknown>;
}

export type PendingChoice =
  | { type: "mulligan"; player: PlayerId }
  | { type: "attackTarget"; attackerId: string; targets: string[] }
  | { type: "critical"; player: PlayerId; options: string[] }
  | { type: "evade"; player: PlayerId; options: string[] }
  | {
      type: "optionalSkill";
      player: PlayerId;
      unitId: string;
      skillIndex: number;
      timing: string;
      payload: Record<string, unknown>;
      prompt: string;
    }
  | {
      type: "skill";
      player: PlayerId;
      unitId: string;
      skillIndex: number;
      prompt: string;
      needs: SkillNeed[];
      step: number;
      chosen: string[][];
    }
  | {
      type: "orb";
      player: PlayerId;
      count: number;
      reason: "break" | "look";
      prompt: string;
    }
  | {
      type: "support";
      player: PlayerId;
      prompt: string;
      effect: "handRetreat" | "handTop" | "handBond" | "allyMove" | "allyUntap" | "enemyMove" | "millTop" | "deploySupport";
      optional: boolean;
      excludeIds?: string[];
      maxCost?: number;
      side?: "attack" | "defense";
    };

export interface SkillNeed {
  kind: "bond" | "otherAlly" | "enemy" | "hand" | "namedHand" | "handToBond" | "handToDeckTop" | "retreat" | "ally" | "otherAllyMove" | "orbLook" | "orbBreak" | "namedAlly" | "deployHand" | "bondToHand" | "deck";
  count: number;
  prompt: string;
  named?: string;
  names?: string[];
  excludeName?: string;
  symbol?: string;
  affinity?: string;
  maxCost?: number;
  minCost?: number;
  maxAttack?: number;
  minAttack?: number;
  distinctNames?: boolean;
  area?: "front" | "back";
  attacked?: boolean;
  untapped?: boolean;
  sameAsMainCharacter?: boolean;
}

export type GameAction =
  | { type: "chooseFirst"; player: PlayerId }
  | { type: "mulligan"; player: PlayerId; redraw: boolean }
  | { type: "bond"; instanceId: string }
  | { type: "skipBond" }
  | { type: "deploy"; instanceId: string; area: Area }
  | { type: "levelUp"; instanceId: string; unitId: string }
  | { type: "classChange"; instanceId: string; unitId: string }
  | { type: "endDeployment" }
  | { type: "move"; unitId: string }
  | { type: "attack"; attackerId: string; defenderId: string }
  | { type: "critical"; instanceId: string | null }
  | { type: "evade"; instanceId: string | null }
  | { type: "endAction" }
  | { type: "activateSkill"; unitId: string; skillIndex: number; targets?: string[] }
  | { type: "chooseSkill"; targetId: string }
  | { type: "confirmCombat" }
  | { type: "chooseOrb"; instanceId: string }
  | { type: "cancelSkill" }
  | { type: "acceptOptionalSkill" }
  | { type: "declineOptionalSkill" }
  | { type: "chooseSupport"; targetId: string | null };
