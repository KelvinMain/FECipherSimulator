import { useEffect, useMemo, useState } from "react";
import { actingPlayer, chooseAction } from "../ai/heuristic";
import { loadCardList, loadCards, loadStarters } from "../data/load";
import { changeCardCount, clearDeck, expandDeck, formatDeckText, parseDeckText, pickAiStarter, starterToDeck, validateDeck, type DeckList } from "../deck/deck";
import { applyAction, createGame } from "../engine/game";
import type { CardDef, GameAction, GameState } from "../engine/types";
import { CardFace } from "./CardFace";
import { CardInspect } from "./CardInspect";
import { MatchTable } from "./MatchTable";

const STORAGE_KEY = "cipher-offline-deck";
const SAVED_KEY = "cipher-offline-saved-decks";
const catalogList = loadCardList();
const catalog = loadCards();
const starters = loadStarters();
const SETS = ["All", "B01", "B02", "B03", "B04", "S01", "S02", "S03", "S04", "S05", "S06"];

function emptyDeck(): DeckList {
  return starterToDeck("S01", starters.S01);
}

function loadSavedDeck(): DeckList {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as DeckList) : emptyDeck();
  } catch {
    return emptyDeck();
  }
}

function loadSavedDecks(): Record<string, DeckList> {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    return raw ? (JSON.parse(raw) as Record<string, DeckList>) : {};
  } catch {
    return {};
  }
}

export function App() {
  const [deck, setDeck] = useState<DeckList>(loadSavedDeck);
  const [aiStarter, setAiStarter] = useState("S02");
  const [query, setQuery] = useState("");
  const [setFilter, setSetFilter] = useState("All");
  const [paste, setPaste] = useState("");
  const [inspect, setInspect] = useState<CardDef | null>(null);
  const [state, setState] = useState<GameState | null>(null);
  const [error, setError] = useState("");
  const [savedDecks, setSavedDecks] = useState<Record<string, DeckList>>(loadSavedDecks);
  const [savedName, setSavedName] = useState("");

  const issues = useMemo(() => validateDeck(deck, catalog), [deck]);
  const deckCount = Object.values(deck.cards).reduce((sum, count) => sum + count, 0);
  const filtered = catalogList.filter((card) => {
    const matchesSet = setFilter === "All" || card.id.startsWith(setFilter);
    const matchesQuery = `${card.id} ${card.cardName}`.toLowerCase().includes(query.toLowerCase());
    return matchesSet && matchesQuery;
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(deck));
  }, [deck]);

  useEffect(() => {
    if (!state || state.phase === "gameover") return;
    if (actingPlayer(state) === 0) return;
    const timer = window.setTimeout(() => {
      try {
        setState((current) => {
          if (!current || current.phase === "gameover" || actingPlayer(current) === 0) return current;
          return applyAction(current, chooseAction(current));
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    }, state.combat || state.pendingChoice?.type === "orb" || state.pendingChoice?.type === "optionalSkill" || state.pendingChoice?.type === "skill" || state.pendingChoice?.type === "support" ? 1200 : 700);
    return () => window.clearTimeout(timer);
  }, [state]);

  function copiesOfName(cardName: string, cards: Record<string, number> = deck.cards): number {
    return Object.entries(cards).reduce((sum, [id, count]) => sum + (catalog[id]?.cardName === cardName ? count : 0), 0);
  }

  function addCard(id: string) {
    const card = catalog[id];
    if (!card || copiesOfName(card.cardName) >= 4) return;
    setDeck((current) => {
      const next = changeCardCount(current, id, 1);
      if (!next.mainCharacterId && card.cost === 1) next.mainCharacterId = id;
      return next;
    });
  }

  function removeCard(id: string) {
    setDeck((current) => changeCardCount(current, id, -1));
  }

  function exportDeck() {
    const text = formatDeckText(deck);
    setPaste(text);
    void navigator.clipboard?.writeText(text);
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(deck.name || "cipher-deck").replace(/[^\w.-]+/g, "-")}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function saveNamedDeck() {
    const name = window.prompt("Save deck as", deck.name || "Custom Deck")?.trim();
    if (!name) return;
    const next = { ...savedDecks, [name]: { ...deck, name, cards: { ...deck.cards } } };
    setSavedDecks(next);
    localStorage.setItem(SAVED_KEY, JSON.stringify(next));
    setSavedName(name);
    setDeck({ ...deck, name });
  }

  function startMatch() {
    setError("");
    const problems = validateDeck(deck, catalog);
    if (problems.length) {
      setError(problems.map((issue) => issue.message).join(" "));
      return;
    }
    const aiId = pickAiStarter(aiStarter, starters);
    const ai = starterToDeck(aiId, starters[aiId]);
    const next = createGame({
      cards: catalog,
      decks: [
        { mainCharacterId: deck.mainCharacterId, cardIds: expandDeck(deck) },
        { mainCharacterId: ai.mainCharacterId, cardIds: expandDeck(ai) },
      ],
      seed: Date.now(),
    });
    setInspect(null);
    setState(next);
  }

  function act(action: GameAction) {
    if (!state) return;
    try {
      setError("");
      setState(applyAction(state, action));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  if (!state) {
    return (
      <div className="app lounge">
        <div className="topbar">
          <div>
            <p className="eyebrow">Offline table</p>
            <h1>Cipher Offline Tester</h1>
          </div>
          <div className="topbar-actions">
            <button type="button" onClick={() => setDeck(starterToDeck("S01", starters.S01))}>Load S01</button>
            <button type="button" onClick={() => setDeck(clearDeck())}>Clear deck</button>
            <button type="button" onClick={saveNamedDeck}>Save deck</button>
            <button type="button" onClick={exportDeck}>Export list</button>
            <button type="button" className="primary" onClick={startMatch}>Start match vs AI</button>
          </div>
        </div>
        <div className={`layout ${inspect ? "with-inspect" : ""}`}>
          <div className="panel deck-panel">
            <h2>Deck · {deckCount}</h2>
            <label>Main Character</label>
            <select value={deck.mainCharacterId} onChange={(event) => setDeck({ ...deck, mainCharacterId: event.target.value })}>
              {!deck.mainCharacterId && <option value="">Choose a Main Character</option>}
              {Object.keys(deck.cards).map((id) => (
                <option key={id} value={id}>{catalog[id]?.cardName ?? id}</option>
              ))}
            </select>
            <label>AI deck</label>
            <select value={aiStarter} onChange={(event) => setAiStarter(event.target.value)}>
              <option value="random">Random starter</option>
              {Object.entries(starters).map(([id, starter]) => (
                <option key={id} value={id}>{starter.name}</option>
              ))}
            </select>
            <label>Saved decks</label>
            <select
              value={savedName}
              onChange={(event) => {
                const name = event.target.value;
                setSavedName(name);
                if (name && savedDecks[name]) setDeck(savedDecks[name]);
              }}
            >
              <option value="">Load a saved deck</option>
              {Object.keys(savedDecks).map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
            <p className={issues.length ? "issue" : "ok"}>{issues.length ? issues.map((issue) => issue.message).join(" ") : "Deck is legal."}</p>
            {error && <p className="issue">{error}</p>}
            <div className="deck-grid">
              {Object.entries(deck.cards).map(([id, count]) => {
                const card = catalog[id];
                const atLimit = card ? copiesOfName(card.cardName) >= 4 : true;
                return (
                  <div key={id} className="deck-entry">
                    <CardFace card={card} onClick={() => setInspect(card ?? null)} />
                    <span className="deck-name">{card?.name ?? id}</span>
                    <div className="qty-row">
                      <button type="button" className="qty-btn minus" onClick={() => removeCard(id)} aria-label={`Remove ${card?.cardName ?? id}`}>−</button>
                      <span className="deck-count">{count}</span>
                      <button type="button" className="qty-btn plus" onClick={() => addCard(id)} disabled={atLimit} aria-label={`Add ${card?.cardName ?? id}`}>+</button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="panel pool-panel">
            <div className="pool-head">
              <h2>Card pool</h2>
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name or number" />
            </div>
            <div className="set-filters">
              {SETS.map((set) => (
                <button key={set} type="button" className={setFilter === set ? "primary" : ""} onClick={() => setSetFilter(set)}>{set}</button>
              ))}
            </div>
            <div className="cards">
              {filtered.map((card) => {
                const count = deck.cards[card.id] ?? 0;
                const atLimit = copiesOfName(card.cardName) >= 4;
                return (
                  <div key={card.id} className="pool-card">
                    <CardFace card={card} compact onClick={() => setInspect(card)} />
                    <span>{card.name}</span>
                    <div className="qty-row">
                      <button type="button" className="qty-btn minus" onClick={() => removeCard(card.id)} disabled={count < 1} aria-label={`Remove ${card.cardName}`}>−</button>
                      <span className="deck-count">{count}</span>
                      <button type="button" className="qty-btn plus" onClick={() => addCard(card.id)} disabled={atLimit} aria-label={`Add ${card.cardName}`}>+</button>
                    </div>
                  </div>
                );
              })}
            </div>
            <details className="paste-box" open={Boolean(paste)}>
              <summary>Deck list</summary>
              <textarea rows={6} value={paste} onChange={(event) => setPaste(event.target.value)} placeholder={"MC B01-003HN\n2 B01-003HN\n4 B01-008N"} />
              <div className="row">
                <button
                  type="button"
                  onClick={() => {
                    try {
                      setDeck(parseDeckText(paste, catalog));
                      setError("");
                    } catch (err) {
                      setError(err instanceof Error ? err.message : String(err));
                    }
                  }}
                >
                  Import list
                </button>
                <button type="button" onClick={exportDeck}>Export list</button>
              </div>
            </details>
          </div>
          {inspect && (
            <div className="panel inspect">
              <div className="inspect-head">
                <h2>Inspect</h2>
                <button type="button" onClick={() => setInspect(null)}>Close</button>
              </div>
              <CardInspect card={inspect} onAdd={() => addCard(inspect.id)} />
              <p className="muted">Art loads from names like B01-001.png and S01-001.png in the cards folder.</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <MatchTable
      state={state}
      inspect={inspect}
      error={error}
      onInspect={setInspect}
      onAct={act}
      onLeave={() => {
        setInspect(null);
        setState(null);
      }}
    />
  );
}
