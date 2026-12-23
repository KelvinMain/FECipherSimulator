#!/usr/bin/env python3
"""Recover missing Season 1 cards, expand nested skill templates, and write starter decks."""

from __future__ import annotations

import json
import re
import time
from pathlib import Path

import build_season1_data as data

ROOT = Path(__file__).resolve().parents[1]
CARDS_PATH = ROOT / "src" / "data" / "season1.json"
STARTERS_PATH = ROOT / "src" / "data" / "starters.json"

RECOVERY_PAGES = [
    "Camilla (Cipher)",
    "Selena (Nohr) (Cipher)",
    "Rolf (Cipher)",
    "Mia (Cipher)",
    "Ilyana (Cipher)",
    "Tsubasa Oribe (Cipher)",
    "Yuliya (Cipher)",
    "Leo (Cipher)",
    "Xander (Cipher)",
    "Draug (Cipher)",
    "Caeda (Cipher)",
    "Reina (Cipher)",
    "Phina (Cipher)",
    "Effie (Cipher)",
    "Wrys (Cipher)",
]

STARTERS = {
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
    "S03": {
        "name": "Birthright",
        "mainCharacter": "B02-003HN",
        "cards": {
            "S03-001ST": 4,
            "S03-002ST": 3,
            "S03-003ST": 2,
            "S03-004ST": 2,
            "S03-005ST": 2,
            "B02-003HN": 2,
            "B02-004R": 1,
            "B02-005HN": 2,
            "B02-007N": 2,
            "B02-009N": 3,
            "B02-011N": 3,
            "B02-013N": 3,
            "B02-014R": 1,
            "B02-015N": 3,
            "B02-018HN": 1,
            "B02-019N": 3,
            "B02-022HN": 1,
            "B02-023N": 3,
            "B02-026R": 1,
            "B02-027N": 3,
            "B02-031N": 1,
            "B02-036N": 2,
            "B02-038N": 2,
        },
    },
    "S04": {
        "name": "Conquest",
        "mainCharacter": "B02-053HN",
        "cards": {
            "S04-001ST": 4,
            "S04-002ST": 3,
            "S04-003ST": 2,
            "S04-004ST": 2,
            "S04-005ST": 2,
            "B02-053HN": 2,
            "B02-054R": 1,
            "B02-055HN": 2,
            "B02-057N": 2,
            "B02-059N": 3,
            "B02-061N": 3,
            "B02-063N": 3,
            "B02-066R": 1,
            "B02-067N": 3,
            "B02-068HN": 1,
            "B02-069N": 3,
            "B02-072R": 1,
            "B02-073N": 3,
            "B02-078HN": 1,
            "B02-079N": 3,
            "B02-081N": 1,
            "B02-082N": 1,
            "B02-088N": 3,
        },
    },
    "S05": {
        "name": "Path of Radiance",
        "mainCharacter": "B03-003HN",
        "cards": {
            "S05-001ST": 4,
            "S05-002ST": 2,
            "S05-003ST": 2,
            "S05-004ST": 3,
            "S05-005ST": 3,
            "B03-003HN": 3,
            "B03-005N": 2,
            "B03-007N": 2,
            "B03-008HN": 2,
            "B03-011N": 3,
            "B03-012HN": 1,
            "B03-013N": 2,
            "B03-014HN": 1,
            "B03-015N": 2,
            "B03-016HN": 1,
            "B03-017HN": 2,
            "B03-018N": 2,
            "B03-020N": 2,
            "B03-025R": 1,
            "B03-026N": 3,
            "B03-028N": 3,
            "B03-032R": 1,
            "B03-033N": 3,
        },
    },
    "S06": {
        "name": "Illusory Revelations",
        "mainCharacter": "B04-053HN",
        "cards": {
            "S06-001ST": 4,
            "S06-002ST": 4,
            "S06-003ST": 2,
            "S06-004ST": 2,
            "S06-005ST": 2,
            "B04-003HN": 2,
            "B04-004N": 3,
            "B04-007HN": 2,
            "B04-008N": 1,
            "B04-017HN": 2,
            "B04-020N": 1,
            "B04-021HN": 2,
            "B04-022N": 2,
            "B04-023HN": 2,
            "B04-024N": 2,
            "B04-053HN": 2,
            "B04-054N": 3,
            "B04-076R": 1,
            "B04-077N": 3,
            "B04-087R": 1,
            "B04-088N": 2,
            "B04-093N": 3,
            "B04-096N": 1,
            "B04-098HN": 1,
        },
    },
}


def page_for(card: dict) -> list[str]:
    name = card["name"]
    pages = [f"{name} (Cipher)", f"{name}(Cipher)"]
    if name == "Selena":
        pages.insert(0, "Selena (Nohr) (Cipher)")
    if name == "Yumina":
        pages.insert(0, "Yuliya (Cipher)")
    if "Corrin" in name:
        pages.extend(["Corrin (Male) (Cipher)", "Corrin (Female) (Cipher)"])
    return pages


def expand_templates(wikitext: str) -> str:
    names = sorted(set(re.findall(r"\{\{(Template:[^}|]+)", wikitext)))
    for name in names:
        token = "{{" + name + "}}"
        if token in data.NESTED_TEMPLATES:
            continue
        try:
            raw = data.fetch(name)
        except Exception:
            continue
        text = data.clean_wiki(raw)
        if text:
            data.NESTED_TEMPLATES[token] = text
        time.sleep(0.08)
    return wikitext


def useful(card: dict) -> bool:
    skills = [s for s in card["skills"] + card["supportSkills"] if s.strip()]
    return bool(card.get("name") and card.get("attack") is not None and (skills or card["cost"] >= 0))


def main() -> None:
    payload = json.loads(CARDS_PATH.read_text(encoding="utf-8"))
    cards = payload["cards"]
    extras: list[dict] = []

    pages = list(RECOVERY_PAGES)
    for card in cards:
        empty = any(not s.strip() for s in card["skills"] + card["supportSkills"]) or (
            not card["skills"] and not card["supportSkills"]
        )
        if empty:
            pages.extend(page_for(card))

    seen = []
    for page in pages:
        if page not in seen:
            seen.append(page)

    for i, page in enumerate(seen, 1):
        try:
            raw = data.fetch(page)
        except Exception as exc:  # noqa: BLE001
            print(f"skip {page}: {exc}")
            continue
        expand_templates(raw)
        parsed = data.parse_templates(raw)
        extras.extend(parsed)
        print(f"{i}/{len(seen)} {page}: {len(parsed)} season1 cards")
        time.sleep(0.1)

    # Fix known wiki card_code typos already stored under the wrong id.
    for card in cards:
        if card["id"] == "B04-004HN" and card["name"] == "Tsubasa Oribe":
            card["id"] = "B04-003HN"
            card["printId"] = "B04-003HN"
            card["prints"] = ["B04-003HN"]
        if card["id"] == "S04-002ST" and card["name"] == "Leo":
            card["id"] = "S04-004ST"
            card["printId"] = "S04-004ST"
            card["prints"] = ["S04-004ST"]

    cleaned = []
    for card in cards + extras:
        card["skills"] = [s for s in card.get("skills", []) if s.strip()]
        card["supportSkills"] = [s for s in card.get("supportSkills", []) if s.strip()]
        card["id"] = data.canonical_id(card["id"]).split("/")[0].strip()
        cleaned.append(card)
    merged = data.merge_cards(cleaned)

    CARDS_PATH.write_text(json.dumps({"cards": merged}, indent=2), encoding="utf-8")
    STARTERS_PATH.write_text(json.dumps(STARTERS, indent=2), encoding="utf-8")

    ids = {card["id"] for card in merged}
    print(f"wrote {len(merged)} cards")
    missing = []
    for setid, count in [("B01", 100), ("B02", 100), ("B03", 100), ("B04", 100)]:
        have = {int(cid.split("-")[1][:3]) for cid in ids if cid.startswith(setid + "-") and cid[4:7].isdigit()}
        missing.extend(f"{setid}-{n:03d}" for n in range(1, count + 1) if n not in have)
    for setid in ["S01", "S02", "S03", "S04", "S05", "S06"]:
        for n in range(1, 6):
            cid = f"{setid}-{n:03d}ST"
            if cid not in ids:
                missing.append(cid)
    print("missing", missing)
    catalog = {card["id"]: card for card in merged}
    for key, starter in STARTERS.items():
        total = sum(starter["cards"].values())
        unknown = [cid for cid in starter["cards"] if cid not in catalog]
        print(key, "size", total, "unknown", unknown)


if __name__ == "__main__":
    main()
