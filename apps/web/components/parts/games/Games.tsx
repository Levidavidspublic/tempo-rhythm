"use client";

import { useEffect, useRef, useState } from "react";
import type { Card, Cards, Move } from "../../../lib/parts/games/cards";
import { first, games, play, stopAfter } from "../../../lib/parts/games/round";
import "./games.css";

type Round = { title: string; rule: string; moves: Move[]; examples: boolean };

function Stone({ shape }: { shape: string }) {
  return <svg viewBox="0 0 100 80" aria-hidden="true" width="82" height="66">
    <path fill="currentColor" d={shape === "Flat" ? "M4 54Q8 31 52 35T96 58Q90 72 42 70T4 54" :
      shape === "Round" ? "M15 43C15 -5 85 -7 85 43S15 85 15 43" :
      "M10 56L42 9Q51 -1 61 12L89 57Q94 72 68 72H30Q3 72 10 56"}/>
    <path fill="none" stroke="var(--tp-paper)" strokeWidth="3" d="M25 51q8 -9 24 -8"/>
  </svg>;
}

function Pace({ minutes, stop }: { minutes: number; stop: () => void }) {
  const [elapsed, set] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const id = setInterval(() => set(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(id);
  }, []);
  const left = minutes * 60 - elapsed;
  return left > 0 ? <div className="game-actions">
    <span role="timer">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} left</span>
    <button type="button" onClick={stop}>Hide timer</button>
  </div> : <p role="status">Time for a pause. You can finish at your pace.</p>;
}

function Review({ cards, hard }: { cards: Cards; hard: Card[] }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [changes, set] = useState(new Map<Card, boolean>());
  async function mark(card: Card, value: boolean) {
    setBusy(true);
    setError(false);
    try {
      if (value) await cards.practiceAgain(card);
      else await cards.undo(card);
      set(new Map(changes).set(card, value));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return <>
    <h3>For another day</h3>
    {hard.map(card => {
      const marked = changes.get(card) ?? card.review;
      return <div key={card.id ?? card.front} className="game-actions">
        <bdi>{card.front}</bdi>
        {marked && <span role="status">In Study for practice</span>}
        {(!card.review || changes.has(card)) && <button type="button" disabled={busy} onClick={() => mark(card, !marked)}>
          {marked ? "Undo save" : "Practice again in Study"}
        </button>}
      </div>;
    })}
    {error && <p role="alert">Couldn’t confirm the change. Check Study before trying again.</p>}
  </>;
}

export default function Games({ cards, leave }: { cards: Cards; leave: () => void }) {
  const [minutes, pace] = useState(0);
  const [count, setCount] = useState(0);
  const [round, setRound] = useState<Round>();
  const [history, record] = useState([first]);
  const [ended, end] = useState(false);
  const [loading, wait] = useState(false);
  const [error, fail] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const turn = history[history.length - 1];
  const move = round?.moves[turn.index];
  const done = !!round && (!move || ended);
  useEffect(() => {
    heading.current?.focus();
  }, [round, turn.index, done]);

  async function open(game: (typeof games)[number]) {
    wait(true);
    fail(false);
    try {
      const make = (await game.load()).default;
      setRound({ ...game, ...make(cards.items) });
      record([first]);
      setCount(count + 1);
      end(false);
    } catch {
      fail(true);
    } finally {
      wait(false);
    }
  }
  function choose(choice?: string) {
    if (move) record([...history, play(turn, move, choice)]);
  }
  return <section className="small-games" aria-label="Small games">
    {!round ? <>
      <h2 className="game-title" tabIndex={-1} ref={heading}>Small games
        <svg width="126" height="66" viewBox="0 0 126 66" aria-hidden="true">
          <circle cx="92" cy="21" r="15" fill="var(--tp-accent-wash)"/>
          <path fill="currentColor" opacity=".35" d="M2 50L28 38L37 39L70 16L84 29L89 28L125 51Z"/>
          <path fill="currentColor" d="M5 51L40 32L49 37L67 25L55 40L80 34L124 51ZM27 55H114L68 58H29ZM60 61H94L82 63Z"/>
          <path fill="var(--tp-paper)" d="M53 28L70 16L78 24L70 21L66 25L66 22Z"/>
        </svg>
      </h2>
      <p>One short round. Stop whenever you like.</p>
      <label className="game-actions">Pace
        <select value={minutes} onChange={event => pace(Number(event.target.value))}>
          <option value="0">No timer</option>
          {[1, 2, 3].map(n => <option key={n} value={n}>{n} min</option>)}
        </select>
      </label>
      <div className="game-list">
        {games.map((game, i) => <button type="button" key={game.title} disabled={loading}
          onClick={() => open(game)}>
          <span aria-hidden="true">{["◌ ◌", "Ⅰ Ⅱ", "＋", "≠", "●"][i]}</span>{game.title}
        </button>)}
      </div>
      {error && <p role="alert">Couldn’t open this game. Try again when connected.</p>}
      <details>
        <summary>Use my Study cards</summary>
        <p>Games use your cards when they fit. Otherwise you’ll see examples.</p>
        <p>Use three short cards for pairs and mistakes. For order, put 3 to 8 steps on separate lines in one answer. For a line, use 3 to 9 words or symbols with spaces.</p>
      </details>
      <button type="button" onClick={leave}>Back to Study</button>
    </> : done ? <>
      <h2 ref={heading} tabIndex={-1}>{count === stopAfter ? "Three rounds. Let’s rest here." : "A good place to pause."}</h2>
      {turn.message && <p dir="auto">{turn.message}</p>}
      {turn.hard.length > 0 && <Review cards={cards} hard={turn.hard}/>}
      <div className="game-actions">
        <button type="button" className="game-main" onClick={leave}>Back to Study</button>
        {count < stopAfter && <button type="button" onClick={() => setRound(undefined)}>Games</button>}
      </div>
    </> : move && <>
      <div className="game-actions">
        <strong>{round.title}</strong>
        <bdi dir="ltr">{turn.index + 1} of {round.moves.length}</bdi>
        {round.examples && <span>Example cards</span>}
      </div>
      <p dir="auto">{round.rule}</p>
      {minutes > 0 && <Pace minutes={minutes} stop={() => pace(0)}/>}
      <h2 tabIndex={-1} ref={heading} dir="auto" data-stone={move.stone}>
        {move.stone && <Stone shape={move.prompt}/>}
        {move.prompt}{move.stone && " stone"}
        <span className="game-reader"> · {turn.index + 1} of {round.moves.length}</span>
      </h2>
      <div className="game-choices" data-stones={move.stone}>
        {move.choices.map(choice => <button type="button" key={choice} onClick={() => choose(choice)}>
          {move.stone && <Stone shape={choice}/>}<bdi>{choice}</bdi>
        </button>)}
      </div>
      <p role="status" dir="auto">{turn.message}</p>
      <div className="game-actions">
        {history.length > 1 && <button type="button" onClick={() => record(history.slice(0, -1))}>Undo</button>}
        {!move.stone && <button type="button" onClick={() => choose()}>Show answer</button>}
        <button type="button" onClick={() => end(true)}>Stop</button>
      </div>
    </>}
  </section>;
}
