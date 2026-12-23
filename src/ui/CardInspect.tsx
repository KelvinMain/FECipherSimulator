import type { CardDef } from "../engine/types";
import { CardFace } from "./CardFace";
import { parseSkill } from "./skillText";

function SkillBlock({ text }: { text: string }) {
  const skill = parseSkill(text);
  return (
    <article className="skill-block">
      <header>
        {skill.timing && <span className={`skill-timing timing-${skill.timing.toLowerCase()}`}>{skill.timing}</span>}
        <strong>{skill.name}</strong>
      </header>
      {skill.cost && <p className="skill-cost">Cost: {skill.cost}</p>}
      <p>{skill.effect || skill.raw}</p>
    </article>
  );
}

export function CardInspect({
  card,
  onAdd,
}: {
  card: CardDef;
  onAdd?: () => void;
}) {
  return (
    <div className="card-inspect">
      <CardFace card={card} />
      <h2>{card.cardName}</h2>
      <p className="inspect-meta">
        {card.className} · Cost {card.cost}
        {card.classChangeCost != null ? `/${card.classChangeCost}` : ""} · {card.attack}/{card.support} · R{card.range}
      </p>
      <p className="inspect-meta">{[card.symbols.join(", "), card.affinities.join(", ")].filter(Boolean).join(" · ")}</p>
      {card.skills.length > 0 && (
        <section>
          <h3>Skills</h3>
          {card.skills.map((skill) => <SkillBlock key={skill} text={skill} />)}
        </section>
      )}
      {card.supportSkills.length > 0 && (
        <section>
          <h3>Support</h3>
          {card.supportSkills.map((skill) => <SkillBlock key={skill} text={skill} />)}
        </section>
      )}
      {card.skills.length === 0 && card.supportSkills.length === 0 && <p className="muted">No skills.</p>}
      {card.quote && <p className="inspect-quote">{card.quote}</p>}
      {onAdd && (
        <button type="button" className="primary" onClick={onAdd}>
          Add to deck
        </button>
      )}
    </div>
  );
}
