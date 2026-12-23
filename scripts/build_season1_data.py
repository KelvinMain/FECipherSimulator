#!/usr/bin/env python3
"""Build Season 1 Cipher card JSON from EmblemWiki raw templates."""

from __future__ import annotations

import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "src" / "data" / "season1.json"
STARTERS_OUT = ROOT / "src" / "data" / "starters.json"

SET_PAGES = [
    "Booster Series 1: The Heroes' Blade of War",
    "Booster Series 2: Divine Flames of Light and Darkness",
    "Booster Series 3: Hopeward Twin Swords",
    "Booster Series 4: Shimmering Illusongs",
    "Starter Deck 1: War of Shadows",
    "Starter Deck 2: Awakening",
    "Starter Deck 3: Birthright",
    "Starter Deck 4: Conquest",
    "Starter Deck 5: Path of Radiance",
    "Starter Deck 6: Illusory Revelations",
]

SEASON1_CODE = re.compile(r"^(B0[1-4]|S0[1-6])-")
NESTED_TEMPLATES = {
    "{{Template:FlyingEmblem}}": "Flying Emblem SUPP If your attacking unit is a Flier, until the end of this combat, that unit gains +20 attack.",
    "{{Template:AttackEmblem}}": "Attack Emblem SUPP Until the end of this combat, your attacking unit gains +20 attack.",
    "{{Template:DefenseEmblem}}": "Defense Emblem SUPP Until the end of this combat, your defending unit gains +20 attack.",
    "{{Template:Growth}}": "",
    "{{Template:Anti-Fliers}}": "Anti-Fliers CONT If this unit is attacking a Flier, this unit gains +30 attack.",
    "{{Template:ArmorExpertise}}": "Armor Expertise CONT If this unit is being attacked by a non-Tome, non-Magic enemy, this unit gains +20 attack.",
    "{{Template:HeavensFlier}}": "Heaven's Flier CONT If this unit is being attacked by a non-Flier enemy, this unit gains +20 attack.",
    "{{Template:WingedDeliverer}}": "Winged Deliverer CONT If this unit is attacking, this unit gains +10 attack.",
    "{{Template:MiracleEmblem}}": "Miracle Emblem SUPP Until the end of this combat, your defending unit gains +20 attack.",
    "{{Template:Dance}}": "Dance ACT [Tap this unit] Choose 1 other ally, and untap that ally.",
}
FIELD_RE = re.compile(r"^\|([a-zA-Z0-9_]+)\s*=\s*(.*)$")
FILE_RE = re.compile(r"\[\[File:[^\|\]]+\|[^\|\]]*\|([^\]]+)\]\]")
LINK_RE = re.compile(r"\[\[(?:[^|\]]*\|)?([^\]]+)\]\]")
BOLD_RE = re.compile(r"'{2,}")
PAGE_LINK_RE = re.compile(r"\[\[([^|\]]+)\|")


def fetch(title: str) -> str:
    seen = set()
    current = title
    while current not in seen:
        seen.add(current)
        url = (
            "https://wiki.serenesforest.net/index.php?"
            + urllib.parse.urlencode({"title": current, "action": "raw"})
        )
        req = urllib.request.Request(url, headers={"User-Agent": "CipherOfflineTester/0.1"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            text = resp.read().decode("utf-8", "replace")
        redirect = re.match(r"#REDIRECT\s*\[\[([^\]|#]+)", text, re.I)
        if not redirect:
            return text
        current = redirect.group(1).strip()
    return ""


def clean_wiki(text: str) -> str:
    text = FILE_RE.sub(r"\1", text)
    text = LINK_RE.sub(r"\1", text)
    text = BOLD_RE.sub("", text)
    text = text.replace("'''", "").replace("''", "")
    text = re.sub(r"<[^>]+>", "", text)
    text = text.replace("&nbsp;", " ")
    for src, dst in NESTED_TEMPLATES.items():
        text = text.replace(src, dst)
    text = re.sub(r"\{\{[^}]+\}\}", "", text)
    return re.sub(r"\s+", " ", text).strip()


def parse_cost(raw: str) -> tuple[int, int | None]:
    raw = raw.strip()
    match = re.match(r"(\d+)\s*\((\d+|X|x|-)\)", raw)
    if match:
        cc = match.group(2)
        return int(match.group(1)), None if cc in {"X", "x", "-"} else int(cc)
    if raw in {"-", "—", ""}:
        return 0, None
    return int(re.search(r"\d+", raw).group(0)), None


def parse_range(raw: str) -> str:
    raw = clean_wiki(raw).replace("–", "-").replace("—", "-")
    return raw or "-"


def parse_int(raw: str, default: int = 0) -> int:
    match = re.search(r"-?\d+", raw or "")
    return int(match.group(0)) if match else default


def iter_templates(wikitext: str) -> list[str]:
    templates = []
    i = 0
    while True:
        start = wikitext.find("{{FETCG0", i)
        if start < 0:
            return templates
        depth = 0
        j = start
        while j < len(wikitext) - 1:
            if wikitext.startswith("{{", j):
                depth += 1
                j += 2
                continue
            if wikitext.startswith("}}", j):
                depth -= 1
                j += 2
                if depth == 0:
                    templates.append(wikitext[start:j])
                    i = j
                    break
                continue
            j += 1
        else:
            return templates


def image_number(fields: dict[str, str]) -> str | None:
    match = re.search(r"(B0[1-4]|S0[1-6])-(\d{3})", fields.get("image", ""))
    return match.group(0) if match else None


def normalize_code(code: str, fields: dict[str, str]) -> str:
    code = code.split("/")[0].replace("()", "").replace("(+)", "").strip()
    image = image_number(fields)
    prefix = re.match(r"((?:B0[1-4]|S0[1-6])-\d{3})", code)
    if image and prefix and prefix.group(1) != image:
        rarity = code[len(prefix.group(1)) :]
        code = image + rarity
    return code.replace("+", "")


def parse_templates(wikitext: str) -> list[dict]:
    cards = []
    for template in iter_templates(wikitext):
        body = template.split("\n", 1)[1] if "\n" in template else ""
        if body.endswith("}}"):
            body = body[:-2]
        if body.endswith("|"):
            body = body[:-1]
        fields: dict[str, str] = {}
        current = None
        for line in body.splitlines():
            field = FIELD_RE.match(line)
            if field:
                current = field.group(1)
                fields[current] = field.group(2)
            elif current:
                fields[current] += " " + line
        code = normalize_code(clean_wiki(fields.get("card_code", "")), fields)
        if not SEASON1_CODE.match(code):
            continue
        skills = []
        for key in ("skill", "skill1", "skill2", "skill3", "skill4"):
            if fields.get(key):
                skills.append(clean_wiki(fields[key]))
        support_skills = []
        for key in ("supportskill", "supportskill1", "supportskill2"):
            if fields.get(key):
                support_skills.append(clean_wiki(fields[key]))
        cost, class_change = parse_cost(fields.get("cost", "0"))
        symbols = [clean_wiki(fields[k]) for k in ("symbol", "symbol2") if fields.get(k)]
        affinities = [
            clean_wiki(fields[k])
            for k in ("affinity", "affinity2", "affinity3", "affinity4", "affinity5")
            if fields.get(k)
        ]
        name = clean_wiki(fields.get("name", ""))
        title = clean_wiki(fields.get("title", ""))
        cards.append(
            {
                "id": code.replace("+", ""),
                "printId": code,
                "name": name,
                "title": title,
                "cardName": f"{name}: {title}" if title else name,
                "cost": cost,
                "classChangeCost": class_change,
                "symbols": symbols,
                "affinities": affinities,
                "attack": parse_int(fields.get("attack", "0")),
                "support": parse_int(fields.get("support", "0")),
                "range": parse_range(fields.get("range", "-")),
                "className": clean_wiki(fields.get("class", "")),
                "classType": clean_wiki(fields.get("class_type", "")),
                "skills": skills,
                "supportSkills": support_skills,
                "quote": clean_wiki(fields.get("quote", "")),
            }
        )
    return cards


def collect_pages() -> dict[str, str]:
    pages: dict[str, str] = {}
    for title in SET_PAGES:
        raw = fetch(title)
        for page in PAGE_LINK_RE.findall(raw):
            if page.endswith("(Cipher)"):
                pages[page] = page
        time.sleep(0.15)
    return pages


def canonical_id(print_id: str) -> str:
    return print_id.replace("+", "")


def booster_key(print_id: str) -> str | None:
    match = re.match(r"^(B0[1-4]-\d{3})", print_id)
    return match.group(1) if match else None


def merge_cards(raw_cards: list[dict]) -> list[dict]:
    by_id: dict[str, dict] = {}
    booster_ids: dict[str, str] = {}
    for card in raw_cards:
        cid = canonical_id(card["printId"])
        key = booster_key(cid)
        if key and not cid.endswith("ST"):
            booster_ids[key] = cid
    for card in raw_cards:
        cid = canonical_id(card["printId"])
        key = booster_key(cid)
        if cid.endswith("ST") and key and key in booster_ids:
            cid = booster_ids[key]
        existing = by_id.get(cid)
        if existing is None:
            card["id"] = cid
            card["prints"] = [card["printId"]]
            by_id[cid] = card
            continue
        if card["printId"] not in existing["prints"]:
            existing["prints"].append(card["printId"])
        if (not existing["skills"] or not any(existing["skills"])) and card["skills"]:
            existing["skills"] = card["skills"]
        if (not existing["supportSkills"] or not any(existing["supportSkills"])) and card["supportSkills"]:
            existing["supportSkills"] = card["supportSkills"]
    return sorted(by_id.values(), key=lambda c: c["id"])


STARTER_DECKS = {
    "S01": {
        "name": "War of Shadows",
        "mainCharacter": "B01-003HN",
        "cards": {
            "B01-003HN": 2,
            "B01-006HN": 2,
            "B01-007R": 1,
            "B01-008N": 3,
            "B01-009R": 1,
            "B01-010N": 3,
            "B01-012N": 2,
            "B01-013HN": 1,
            "B01-014N": 2,
            "B01-018HN": 2,
            "B01-019N": 2,
            "B01-020N": 2,
            "B01-021HN": 2,
            "B01-024HN": 2,
            "B01-026N": 3,
            "B01-028R": 1,
            "B01-029N": 3,
            "B01-036N": 2,
            "S01-001ST": 4,
            "S01-002ST": 2,
            "S01-003ST": 2,
            "S01-004ST": 3,
            "S01-005ST": 3,
        },
    },
    "S02": {
        "name": "Awakening",
        "mainCharacter": "B01-053HN",
        "cards": {
            "B01-053HN": 2,
            "B01-055N": 2,
            "B01-057R": 1,
            "B01-058N": 2,
            "B01-059R": 1,
            "B01-060N": 3,
            "B01-061N": 2,
            "B01-062HN": 1,
            "B01-063N": 2,
            "B01-064HN": 3,
            "B01-065N": 2,
            "B01-066HN": 3,
            "B01-067N": 2,
            "B01-069N": 2,
            "B01-070R": 1,
            "B01-071N": 3,
            "B01-072N": 2,
            "B01-076N": 2,
            "S02-001ST": 4,
            "S02-002ST": 3,
            "S02-003ST": 3,
            "S02-004ST": 2,
            "S02-005ST": 2,
        },
    },
}


def main() -> None:
    pages = collect_pages()
    raw_cards: list[dict] = []
    missing = []
    for i, page in enumerate(sorted(pages), 1):
        try:
            raw_cards.extend(parse_templates(fetch(page)))
        except Exception as exc:  # noqa: BLE001
            missing.append(f"{page}: {exc}")
        if i % 20 == 0:
            print(f"fetched {i}/{len(pages)} character pages")
        time.sleep(0.12)
    cards = merge_cards(raw_cards)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"cards": cards}, indent=2), encoding="utf-8")
    STARTERS_OUT.write_text(json.dumps(STARTER_DECKS, indent=2), encoding="utf-8")
    print(f"wrote {len(cards)} cards to {OUT}")
    if missing:
        print("missing pages:")
        for item in missing:
            print(" ", item)


if __name__ == "__main__":
    main()
