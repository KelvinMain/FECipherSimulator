import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { actingPlayer } from "../ai/heuristic";
import { combatPreview, getLegalActions } from "../engine/game";
import { allUnits, canPayDeploy, unitDef } from "../engine/helpers";
import { continuousMods } from "../skills/runtime";
import type { CardDef, CombatParts, GameAction, GameState, PlayerState, Unit } from "../engine/types";
import { CardFace } from "./CardFace";
import { CardInspect } from "./CardInspect";
import { actionForDrop, dropFailureReason, dropIsUseful, parseDropTarget, type DragPayload, type DropTarget } from "./drag";
import { actionLabel, hudTurnLabel } from "./labels";

function phaseHint(state: GameState, attackFrom: string | null): string {
  if (state.phase === "setup") return "Choose who takes the first turn.";
  if (state.phase === "mulligan") return "Keep this hand, or take a mulligan.";
  if (state.pendingChoice?.type === "orb") return state.pendingChoice.prompt;
  if (state.pendingChoice?.type === "skill") return `${state.pendingChoice.prompt} Cancel if this was a mistake.`;
  if (state.pendingChoice?.type === "optionalSkill") return state.pendingChoice.prompt;
  if (state.pendingChoice?.type === "support") return state.pendingChoice.prompt;
  if (state.combat?.step === "critical") return "Drag a matching card onto your attacker for a critical, or decline.";
  if (state.combat?.step === "evade") return "Drag a matching card from hand to evade, or decline.";
  if (state.combat?.step === "result") return state.combat.result?.outcome ?? "Combat resolved.";
  if (attackFrom) return "Click an enemy in range to attack.";
  if (state.phase === "bond") return "Drag a card from your hand onto your Bond Area.";
  if (state.phase === "deployment") return "Click a hand card to deploy, or drag it onto a line or a same-name unit.";
  if (state.phase === "action" && state.turn === 1 && state.activePlayer === state.firstPlayer) {
    return "First player cannot attack on turn 1. Click a unit to move or use a skill.";
  }
  if (state.phase === "action") return "Click a unit to move, attack, or use a skill. You can also drag.";
  if (state.phase === "gameover") return state.winner === 0 ? "You win." : "The AI wins.";
  return "Waiting for the next play.";
}

function isPhaseAction(action: GameAction): boolean {
  return (
    action.type === "mulligan" ||
    action.type === "chooseFirst" ||
    action.type === "skipBond" ||
    action.type === "endDeployment" ||
    action.type === "endAction" ||
    action.type === "confirmCombat" ||
    action.type === "cancelSkill" ||
    action.type === "acceptOptionalSkill" ||
    action.type === "declineOptionalSkill" ||
    (action.type === "chooseSupport" && action.targetId === null) ||
    (action.type === "critical" && action.instanceId === null) ||
    (action.type === "evade" && action.instanceId === null)
  );
}

function remainingDeploy(player: PlayerState): number {
  return Math.max(0, player.bonds.length - player.deploymentSpent);
}

function partsText(parts: CombatParts): string {
  const bits = [`${parts.base}`];
  if (parts.support) bits.push(`+${parts.support} support`);
  if (parts.bonus) bits.push(`+${parts.bonus}`);
  if (parts.temp) bits.push(`+${parts.temp} skill`);
  if (parts.critical) bits.push("x2 critical");
  return bits.join(" ");
}

function skillWarning(skill: string): string {
  const taps: string[] = [];
  if (/Tap This Unit|Tap this unit/i.test(skill)) taps.push("this unit");
  if (/Tap 1 other ally/i.test(skill)) taps.push("1 other ally");
  return taps.length ? `Taps ${taps.join(" and ")}.` : "";
}

function Pile({ label, count }: { label: string; count: number }) {
  return (
    <div className="pile">
      <div className="pile-stack">
        {count > 0 ? <CardFace faceDown compact /> : <div className="pile-empty" />}
        {count > 1 && <div className="pile-stack-2" />}
        <span className="pile-count">{count}</span>
      </div>
      <em>{label}</em>
    </div>
  );
}

export function MatchTable({
  state,
  inspect,
  error,
  onInspect,
  onAct,
  onLeave,
}: {
  state: GameState;
  inspect: CardDef | null;
  error: string;
  onInspect: (card: CardDef | null) => void;
  onAct: (action: GameAction) => void;
  onLeave: () => void;
}) {
  const you = state.players[0];
  const foe = state.players[1];
  const humanTurn = actingPlayer(state) === 0;
  const legal = humanTurn ? getLegalActions(state) : [];
  const phaseActions = legal.filter(isPhaseAction);
  const skillTargets = new Set(
    legal.flatMap((action) => {
      if (action.type === "chooseSkill" || action.type === "chooseOrb" || action.type === "chooseSupport") {
        return [action.type === "chooseOrb" ? action.instanceId : action.targetId].filter((id): id is string => Boolean(id));
      }
      return [];
    }),
  );
  const [drag, setDrag] = useState<{
    payload: DragPayload;
    card: CardDef;
    x: number;
    y: number;
    tilt: number;
    moved: boolean;
    anchor: { left: number; right: number; top: number; bottom: number };
  } | null>(null);
  const [notice, setNotice] = useState("");
  const [menu, setMenu] = useState<{ kind: "unit" | "hand"; id: string; x: number; y: number } | null>(null);
  const [attackFrom, setAttackFrom] = useState<string | null>(null);
  const dragRef = useRef(drag);
  dragRef.current = drag;
  const origin = useRef({ x: 0, y: 0 });
  const stateRef = useRef(state);
  const legalRef = useRef(legal);
  const onActRef = useRef(onAct);
  const onInspectRef = useRef(onInspect);
  stateRef.current = state;
  legalRef.current = legal;
  onActRef.current = onAct;
  onInspectRef.current = onInspect;

  const dropClass = (target: DropTarget) => {
    if (!drag) return "";
    return dropIsUseful(state, legal, drag.payload, target) ? "drop-ok" : "drop-idle";
  };

  function chooseIfLegal(targetId: string): boolean {
    if (legal.some((action) => action.type === "chooseSkill" && action.targetId === targetId)) {
      onAct({ type: "chooseSkill", targetId });
      return true;
    }
    if (legal.some((action) => action.type === "chooseOrb" && action.instanceId === targetId)) {
      onAct({ type: "chooseOrb", instanceId: targetId });
      return true;
    }
    if (legal.some((action) => action.type === "chooseSupport" && action.targetId === targetId)) {
      onAct({ type: "chooseSupport", targetId });
      return true;
    }
    return false;
  }

  function beginDrag(event: ReactPointerEvent, payload: DragPayload, card: CardDef) {
    if (!humanTurn) {
      onInspect(card);
      return;
    }
    event.preventDefault();
    origin.current = { x: event.clientX, y: event.clientY };
    const rect = event.currentTarget.getBoundingClientRect();
    const nextDrag = {
      payload,
      card,
      x: event.clientX,
      y: event.clientY,
      tilt: 0,
      moved: false,
      anchor: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom },
    };
    dragRef.current = nextDrag;
    setDrag(nextDrag);

    const move = (moveEvent: PointerEvent) => {
      const current = dragRef.current;
      if (!current) return;
      const dx = moveEvent.clientX - origin.current.x;
      const dy = moveEvent.clientY - origin.current.y;
      const updated = {
        ...current,
        x: moveEvent.clientX,
        y: moveEvent.clientY,
        tilt: Math.max(-16, Math.min(16, dx / 10)),
        moved: current.moved || Math.hypot(dx, dy) > 6,
      };
      dragRef.current = updated;
      setDrag(updated);
    };
    const up = (upEvent: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      const current = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (!current) return;
      if (!current.moved) {
        if (current.payload.kind === "hand" && chooseIfLegal(current.payload.instanceId)) return;
        if (current.payload.kind === "unit" && chooseIfLegal(current.payload.unitId)) return;
        if (current.payload.kind === "unit") {
          setMenu({ kind: "unit", id: current.payload.unitId, x: current.anchor.right, y: current.anchor.top });
          return;
        }
        setMenu({ kind: "hand", id: current.payload.instanceId, x: current.anchor.right, y: current.anchor.top });
        return;
      }
      const node = document.elementFromPoint(upEvent.clientX, upEvent.clientY);
      const zone = node?.closest("[data-drop]") as HTMLElement | null;
      const target = parseDropTarget(zone?.dataset.drop ?? null);
      if (!target) {
        setNotice("Drop the card onto a highlighted zone.");
        return;
      }
      const action = actionForDrop(stateRef.current, legalRef.current, current.payload, target);
      if (action) {
        setNotice("");
        setMenu(null);
        setAttackFrom(null);
        onActRef.current(action);
        return;
      }
      setNotice(dropFailureReason(stateRef.current, legalRef.current, current.payload, target) ?? "That drop is not legal.");
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  useEffect(() => () => {
    dragRef.current = null;
  }, []);

  useEffect(() => {
    setMenu(null);
    setAttackFrom(null);
  }, [state]);

  const handStyle = useMemo(() => {
    const n = Math.max(you.hand.length, 1);
    return you.hand.map((_, index) => {
      const offset = index - (n - 1) / 2;
      return {
        transform: `rotate(${offset * 2}deg) translateY(${Math.abs(offset) * 2}px)`,
        zIndex: index + 1,
      };
    });
  }, [you.hand]);

  const liveCombat = combatPreview(state);
  const recentLog = state.log.slice(-3);
  const attackerSupport = state.combat?.attackerSupport.card && !state.combat.attackerSupport.failed
    ? state.cards[state.combat.attackerSupport.card.cardId]
    : null;
  const defenderSupport = state.combat?.defenderSupport.card && !state.combat.defenderSupport.failed
    ? state.cards[state.combat.defenderSupport.card.cardId]
    : null;

  const copyIndexFor = (player: PlayerState, instanceId: string) => {
    const card = player.hand.find((item) => item.instanceId === instanceId);
    if (!card) return undefined;
    const name = state.cards[card.cardId].cardName;
    const copies = player.hand.filter((item) => state.cards[item.cardId].cardName === name);
    if (copies.length < 2) return undefined;
    return copies.findIndex((item) => item.instanceId === instanceId) + 1;
  };

  const renderSupport = (unit: Unit) => {
    if (!state.combat) return null;
    if (state.combat.attackerId === unit.instanceId && attackerSupport) {
      return <CardFace card={attackerSupport} compact className="support-beside" />;
    }
    if (state.combat.defenderId === unit.instanceId && defenderSupport) {
      return <CardFace card={defenderSupport} compact className="support-beside" />;
    }
    return null;
  };

  const renderUnit = (unit: Unit, owner: "you" | "foe") => {
    const def = unitDef(state, unit);
    const liveAttack = def.attack + continuousMods(state, unit, "idle", null, null).attackBonus + (unit.tempAttack ?? 0);
    const drop = owner === "you" ? `unit:${unit.instanceId}` : `enemy:${unit.instanceId}`;
    const target: DropTarget = owner === "you" ? { type: "unit", unitId: unit.instanceId } : { type: "enemy", unitId: unit.instanceId };
    const attacking = state.combat?.attackerId === unit.instanceId;
    const defending = state.combat?.defenderId === unit.instanceId;
    const attackReady = Boolean(attackFrom && owner === "foe" && legal.some((action) => action.type === "attack" && action.attackerId === attackFrom && action.defenderId === unit.instanceId));
    return (
      <div
        key={unit.instanceId}
        className={`slot ${dropClass(target)} ${attacking ? "is-attacker" : ""} ${defending ? "is-defender" : ""} ${skillTargets.has(unit.instanceId) || attackReady ? "skill-target" : ""}`}
        data-drop={drop}
      >
        <CardFace
          card={def}
          tapped={unit.tapped}
          tempAttack={unit.tempAttack}
          combatTotal={attacking ? liveCombat?.attackTotal : defending ? liveCombat?.defenseTotal : liveAttack !== def.attack ? liveAttack : undefined}
          compact
          selected={inspect?.id === def.id}
          onPointerDown={(event) => {
            if (skillTargets.has(unit.instanceId)) {
              event.preventDefault();
              chooseIfLegal(unit.instanceId);
              return;
            }
            if (attackFrom && owner === "foe") {
              event.preventDefault();
              const attack = legal.find((action) => action.type === "attack" && action.attackerId === attackFrom && action.defenderId === unit.instanceId);
              if (attack) onAct(attack);
              else setNotice("That enemy is out of range.");
              return;
            }
            if (owner === "you") beginDrag(event, { kind: "unit", unitId: unit.instanceId }, def);
            else onInspect(def);
          }}
        />
        {renderSupport(unit)}
      </div>
    );
  };

  const renderBonds = (player: PlayerState) =>
    player.bonds.map((bond) => (
      <div key={bond.instanceId} className={`slot bond-slot ${skillTargets.has(bond.instanceId) ? "skill-target" : ""}`}>
        <CardFace
          card={state.cards[bond.cardId]}
          compact
          faceDown={false}
          flipped={!bond.faceUp}
          dimmed={!bond.faceUp}
          onClick={() => {
            if (!chooseIfLegal(bond.instanceId)) onInspect(state.cards[bond.cardId]);
          }}
        />
      </div>
    ));

  const renderOrbs = (player: PlayerState) => (
    <div className="orbs">
      <em>Orbs</em>
      <div className="orb-cards">
        {player.orbs.map((orb) => (
          <div key={orb.instanceId} className={`orb-card ${skillTargets.has(orb.instanceId) ? "skill-target" : ""}`}>
            <CardFace
              faceDown
              compact
              hideBackLabel
              onClick={() => {
                if (!chooseIfLegal(orb.instanceId)) setNotice("Orbs stay face-down until they break or a skill looks at one.");
              }}
            />
          </div>
        ))}
      </div>
      <strong>{player.orbs.length}</strong>
    </div>
  );

  const menuUnit = menu?.kind === "unit" ? allUnits(you).find((unit) => unit.instanceId === menu.id) : null;
  const menuHand = menu?.kind === "hand" ? you.hand.find((card) => card.instanceId === menu.id) : null;
  const menuActions = menuUnit
    ? legal.filter((action) =>
        (action.type === "move" && action.unitId === menuUnit.instanceId) ||
        (action.type === "activateSkill" && action.unitId === menuUnit.instanceId) ||
        (action.type === "attack" && action.attackerId === menuUnit.instanceId),
      )
    : menuHand
      ? legal.filter((action) =>
          (action.type === "deploy" && action.instanceId === menuHand.instanceId) ||
          ((action.type === "classChange" || action.type === "levelUp") && action.instanceId === menuHand.instanceId) ||
          (action.type === "bond" && action.instanceId === menuHand.instanceId) ||
          (action.type === "critical" && action.instanceId === menuHand.instanceId) ||
          (action.type === "evade" && action.instanceId === menuHand.instanceId),
        )
      : [];

  return (
    <div className={`table-shell ${drag?.moved ? "is-dragging" : ""} ${inspect ? "with-inspect" : ""}`}>
      <header className="table-hud">
        <div className="hud-meta">
          <strong>Turn {state.turn}</strong>
          <span>{state.phase}</span>
          <span>{hudTurnLabel(state, actingPlayer(state))}</span>
          {state.phase === "deployment" && <span>Deploy left {remainingDeploy(you)}</span>}
          {state.winner !== null && <span>{state.winner === 0 ? "You win" : "AI wins"}</span>}
        </div>
        <p>{phaseHint(state, attackFrom)}</p>
        <div className="hud-actions">
          {phaseActions.map((action, index) => (
            <button key={index} type="button" className="primary" onClick={() => onAct(action)}>
              {actionLabel(state, action)}
            </button>
          ))}
          <details className="log-drawer">
            <summary>Log</summary>
            <div className="log">
              {state.log.slice(-24).map((line, index) => <div key={index}>{line}</div>)}
            </div>
          </details>
          <button type="button" onClick={onLeave}>Back to deck</button>
        </div>
      </header>
      {(error || notice) && <p className="issue table-error">{error || notice}</p>}
      {recentLog.length > 0 && (
        <div className="log-ticker">
          {recentLog.map((line, index) => <span key={index}>{line}</span>)}
        </div>
      )}

      <div className="table-stage">
        <div className="table-main">
        <div className="playmat">
          <section className="seat foe">
            <div className="seat-side">
              <Pile label="Deck" count={foe.deck.length} />
              <Pile label="Retreat" count={foe.retreat.length} />
              <Pile label="Hand" count={foe.hand.length} />
            </div>
            <div className="seat-field foe-field">
              <div className="lane bond-lane">
                <div className="lane-cards">{renderBonds(foe)}</div>
              </div>
              <div className="lane">
                <div className="lane-cards">{foe.back.map((unit) => renderUnit(unit, "foe"))}</div>
              </div>
              <div className="lane">
                <div className="lane-cards">{foe.front.map((unit) => renderUnit(unit, "foe"))}</div>
              </div>
            </div>
            <div className="seat-side">
              {renderOrbs(foe)}
            </div>
          </section>

          <section className="seat you">
            <div className="seat-side">
              {renderOrbs(you)}
            </div>
            <div className="seat-field you-field">
              <div className={`lane ${dropClass({ type: "front" })}`} data-drop="front">
                <div className="lane-cards">{you.front.map((unit) => renderUnit(unit, "you"))}</div>
              </div>
              <div className={`lane ${dropClass({ type: "back" })}`} data-drop="back">
                <div className="lane-cards">{you.back.map((unit) => renderUnit(unit, "you"))}</div>
              </div>
              <div className={`lane bond-lane ${dropClass({ type: "bond" })}`} data-drop="bond">
                <div className="lane-cards">{renderBonds(you)}</div>
              </div>
            </div>
            <div className="seat-side">
              <Pile label="Deck" count={you.deck.length} />
              <Pile label="Retreat" count={you.retreat.length} />
            </div>
          </section>
        </div>

        {liveCombat && (
          <div className="combat-readout">
            <strong>{liveCombat.attackTotal}</strong>
            <span>{partsText(liveCombat.attackParts)}</span>
            <em>vs</em>
            <strong>{liveCombat.defenseTotal}</strong>
            <span>{partsText(liveCombat.defenseParts)}</span>
            {state.combat?.attackerSupport.failed && <span>Attack support failed</span>}
            {state.combat?.defenderSupport.failed && <span>Defense support failed</span>}
            {state.combat?.step === "result" && <b>{liveCombat.outcome}</b>}
          </div>
        )}

        {state.pendingChoice?.type === "skill" && (state.pendingChoice.needs[state.pendingChoice.step]?.kind === "retreat" || state.pendingChoice.needs[state.pendingChoice.step]?.kind === "deck") && (
          <div className="choice-picker">
            <strong>{state.pendingChoice.prompt}</strong>
            <div className="choice-cards">
              {(state.pendingChoice.needs[state.pendingChoice.step]?.kind === "deck" ? you.deck : you.retreat)
                .filter((card) => skillTargets.has(card.instanceId))
                .map((card) => (
                  <CardFace key={card.instanceId} card={state.cards[card.cardId]} compact onClick={() => chooseIfLegal(card.instanceId)} />
                ))}
            </div>
          </div>
        )}

        {menu && (menuActions.length > 0 || menuUnit || menuHand) && (
          <div
            className="card-menu"
            style={{
              left: Math.min(Math.max(menu.x + 10, 12), window.innerWidth - 260),
              top: Math.min(Math.max(menu.y, 72), window.innerHeight - 220),
              right: "auto",
              transform: "none",
            }}
          >
            {menuUnit && legal.some((action) => action.type === "attack" && action.attackerId === menuUnit.instanceId) && (
              <button type="button" onClick={() => { setAttackFrom(menuUnit.instanceId); setMenu(null); }}>Attack</button>
            )}
            {menuActions.filter((action) => action.type !== "attack" && action.type !== "bond").map((action, index) => (
              <button
                key={index}
                type="button"
                onClick={() => {
                  setMenu(null);
                  onAct(action);
                }}
              >
                {action.type === "activateSkill" && menuUnit
                  ? `${unitDef(state, menuUnit).skills[action.skillIndex]?.split(" ACT")[0]}${skillWarning(unitDef(state, menuUnit).skills[action.skillIndex] ?? "") ? ` · ${skillWarning(unitDef(state, menuUnit).skills[action.skillIndex] ?? "")}` : ""}`
                  : actionLabel(state, action)}
              </button>
            ))}
            {menuHand && state.phase === "bond" && <span className="muted">Drag this card to your Bond Area.</span>}
            <button
              type="button"
              onClick={() => {
                const card = menuUnit ? unitDef(state, menuUnit) : menuHand ? state.cards[menuHand.cardId] : null;
                setMenu(null);
                if (card) onInspect(card);
              }}
            >
              Inspect
            </button>
            <button type="button" onClick={() => setMenu(null)}>Close</button>
          </div>
        )}

        <section className="hand-fan">
          {you.hand.map((card, index) => {
            const def = state.cards[card.cardId];
            const unaffordable = state.phase === "deployment" && !canPayDeploy(state, you, def, def.classChangeCost ?? def.cost) && !canPayDeploy(state, you, def, def.cost);
            return (
              <div key={card.instanceId} className={`hand-slot ${skillTargets.has(card.instanceId) ? "skill-target" : ""}`} style={handStyle[index]}>
                <CardFace
                  card={def}
                  cost={def.cost}
                  copyIndex={copyIndexFor(you, card.instanceId)}
                  dimmed={unaffordable}
                  selected={inspect?.id === card.cardId}
                  dragging={drag?.payload.kind === "hand" && drag.payload.instanceId === card.instanceId}
                  onPointerDown={(event) => beginDrag(event, { kind: "hand", instanceId: card.instanceId }, def)}
                />
              </div>
            );
          })}
        </section>

        </div>

        {inspect && (
          <aside className="inspect-flyout">
            <button type="button" className="flyout-close" onClick={() => onInspect(null)}>Close</button>
            <CardInspect card={inspect} />
          </aside>
        )}
      </div>

      {drag?.moved && (
        <div className="drag-ghost" style={{ left: drag.x, top: drag.y, transform: `translate(-50%, -60%) rotate(${drag.tilt}deg)` }}>
          <CardFace card={drag.card} />
        </div>
      )}
    </div>
  );
}
