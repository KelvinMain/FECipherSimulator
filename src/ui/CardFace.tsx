import { useEffect, useState, type CSSProperties, type PointerEvent } from "react";
import { cardNumberId } from "../data/load";
import type { CardDef } from "../engine/types";
import { cardImageUrls, missingArtHint, subscribeCardArt } from "./cardArt";

export function CardFace({
  card,
  tapped,
  compact,
  faceDown,
  selected,
  dragging,
  tempAttack,
  cost,
  copyIndex,
  dimmed,
  combatTotal,
  flipped,
  hideBackLabel,
  className,
  style,
  onClick,
  onPointerDown,
}: {
  card?: CardDef;
  tapped?: boolean;
  compact?: boolean;
  faceDown?: boolean;
  selected?: boolean;
  dragging?: boolean;
  tempAttack?: number;
  cost?: number;
  copyIndex?: number;
  dimmed?: boolean;
  combatTotal?: number;
  flipped?: boolean;
  hideBackLabel?: boolean;
  className?: string;
  style?: CSSProperties;
  onClick?: () => void;
  onPointerDown?: (event: PointerEvent<HTMLButtonElement>) => void;
}) {
  const [, setArtTick] = useState(0);
  const urls = card && !faceDown ? cardImageUrls(card) : [];
  const [index, setIndex] = useState(0);
  const failed = !card || faceDown || index >= urls.length;

  useEffect(() => subscribeCardArt(() => setArtTick((value) => value + 1)), []);

  useEffect(() => {
    setIndex(0);
  }, [card?.id, faceDown, urls.join("|")]);

  return (
    <button
      className={`card-face ${tapped ? "tapped" : ""} ${compact ? "compact" : ""} ${selected ? "selected" : ""} ${dragging ? "dragging" : ""} ${faceDown || !card ? "facedown" : ""} ${dimmed ? "dimmed" : ""} ${flipped ? "flipped" : ""} ${className ?? ""}`}
      onClick={onClick}
      onPointerDown={onPointerDown}
      style={style}
      type="button"
      aria-label={card && !faceDown ? card.cardName : "Face-down card"}
    >
      {tapped && <span className="tap-badge">Tapped</span>}
      {flipped && <span className="tap-badge">Flipped</span>}
      {tempAttack ? <span className="buff-badge">+{tempAttack}</span> : null}
      {cost != null && <span className="cost-badge">{cost}</span>}
      {copyIndex != null && <span className="copy-badge">{copyIndex}</span>}
      {combatTotal != null && <span className="combat-total">{combatTotal}</span>}
      {!failed && card ? (
        <img src={urls[index]} alt={card.cardName} draggable={false} onError={() => setIndex((value) => value + 1)} />
      ) : faceDown || !card ? (
        <div className={`card-back ${hideBackLabel ? "plain" : ""}`} aria-hidden="true">
          {!hideBackLabel && <span>Cipher</span>}
        </div>
      ) : (
        <div className="card-fallback">
          <div className="fallback-top">
            <span>{cardNumberId(card.id)}</span>
            <span>Cost {card.cost}</span>
          </div>
          <strong>{card.name}</strong>
          <em>{card.title}</em>
          <div className="fallback-stats">
            <span>
              <b>{card.attack}</b>
              ATK
            </span>
            <span>
              <b>{card.support}</b>
              SUP
            </span>
            <span>
              <b>{card.range}</b>
              RNG
            </span>
          </div>
          <small>{card.className}</small>
          <small className="fallback-file">{missingArtHint(card)}</small>
        </div>
      )}
    </button>
  );
}
