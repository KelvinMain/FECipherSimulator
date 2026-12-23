export interface ParsedSkill {
  name: string;
  timing: string;
  cost: string | null;
  effect: string;
  raw: string;
}

export function parseSkill(raw: string): ParsedSkill {
  const support = raw.match(/^(Attack Support|Defense Support)\s+(.+?)\s+Support\s+(.*)$/);
  if (support) {
    return {
      name: `${support[1]} ${support[2]}`,
      timing: "Support",
      cost: null,
      effect: support[3].trim(),
      raw,
    };
  }

  const match = raw.match(/^(.+?)\s+(ACT|AUTO|CONT|SUPP|SPEC|Trigger|SPECIAL)\b\s*(?:\[([^\]]*)\])?\s*(.*)$/);
  if (!match) {
    return { name: raw, timing: "", cost: null, effect: "", raw };
  }

  return {
    name: match[1].trim(),
    timing: match[2],
    cost: match[3]?.trim() || null,
    effect: match[4].trim(),
    raw,
  };
}
