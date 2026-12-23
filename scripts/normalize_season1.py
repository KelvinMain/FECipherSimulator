#!/usr/bin/env python3
from __future__ import annotations

import json
import re
from pathlib import Path

from build_season1_data import fetch, merge_cards, parse_templates

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "src" / "data" / "season1.json"

MISSING_PAGES = [
    "Camilla (Cipher)",
    "Selena (Cipher)",
    "Rolf (Cipher)",
    "Mia (Cipher)",
    "Ilyana (Cipher)",
    "Shinon (Cipher)",
    "Tsubasa Oribe (Cipher)",
    "Yumina (Cipher)",
    "Yubello (Cipher)",
    "Anna (Cipher)",
    "Leo (Cipher)",
]


def normalize_id(card_id: str) -> str:
    card_id = card_id.replace("()", "").replace("(+)", "").replace("+", "")
    card_id = card_id.split("/")[0].strip()
    card_id = re.sub(r"B04-97N", "B04-097N", card_id)
    return card_id


def main() -> None:
    payload = json.loads(DATA.read_text(encoding="utf-8"))
    extras = []
    for page in MISSING_PAGES:
        extras.extend(parse_templates(fetch(page)))
    cards = []
    for card in payload["cards"] + extras:
        card["id"] = normalize_id(card["id"])
        card["printId"] = normalize_id(card.get("printId", card["id"]))
        card["prints"] = [normalize_id(p) for p in card.get("prints", [card["id"]])]
        cards.append(card)
    merged = merge_cards(cards)
    DATA.write_text(json.dumps({"cards": merged}, indent=2), encoding="utf-8")
    print(f"normalized to {len(merged)} cards")


if __name__ == "__main__":
    main()
