#!/usr/bin/env python3
"""Fill Season 1 cards missed because of wiki link typos."""

from __future__ import annotations

import json
import re
import time
from pathlib import Path

from build_season1_data import SET_PAGES, fetch, merge_cards, parse_templates

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "src" / "data" / "season1.json"
LINK = re.compile(r"\[\[([^|\]]+)\|([^\]]+)\]\]")
CODE = re.compile(r"(B0[1-4]-\d{3}[A-Z+]*|S0[1-6]-\d{3}ST(?:\(\+\)|\+)?)")


def candidate_pages(raw_link: str, display: str) -> list[str]:
    name = display.split(":")[0].strip()
    pages = [
        raw_link,
        raw_link.replace("(CIpher)", "(Cipher)").replace("(cipher)", "(Cipher)"),
        f"{name} (Cipher)",
        f"{name}(Cipher)",
    ]
    if "Corrin" in name:
        pages.extend(["Corrin (Male) (Cipher)", "Corrin (Female) (Cipher)"])
    if "Robin" in name:
        pages.extend(["Robin (Male) (Cipher)", "Robin (Female) (Cipher)"])
    seen = []
    for page in pages:
        if page not in seen:
            seen.append(page)
    return seen


def main() -> None:
    payload = json.loads(DATA.read_text(encoding="utf-8"))
    cards = payload["cards"]
    have = {card["id"] for card in cards}
    needed: list[tuple[str, str, str]] = []
    for title in SET_PAGES:
        raw = fetch(title)
        for link, display in LINK.findall(raw):
            window_start = max(0, raw.find(display) - 180)
            window = raw[window_start : raw.find(display) + 80]
            codes = CODE.findall(window)
            if not codes:
                continue
            needed.append((codes[-1], link, display))
        time.sleep(0.1)

    extras = []
    for code, link, display in needed:
        canon = code.replace("(+)", "").replace("+", "").replace("()", "")
        if canon.endswith("ST") and canon.startswith("B"):
            continue
        if any(card_id.startswith(canon[:7]) and card_id[4:7] == canon[4:7] for card_id in have) and not canon.startswith("S"):
            # booster number already present
            number = canon.split("-")[1][:3]
            if any(card["id"].startswith(canon[:4]) and card["id"].split("-")[1][:3] == number for card in cards):
                continue
        if canon in have or any(card["id"].startswith(canon[:8]) for card in cards if canon.startswith("S")):
            if canon in have:
                continue
        for page in candidate_pages(link, display):
            try:
                parsed = parse_templates(fetch(page))
            except Exception:
                continue
            if parsed:
                extras.extend(parsed)
                print(f"recovered from {page}")
                break
        time.sleep(0.1)

    merged = merge_cards(cards + extras)
    DATA.write_text(json.dumps({"cards": merged}, indent=2), encoding="utf-8")
    print(f"now {len(merged)} cards")


if __name__ == "__main__":
    main()
