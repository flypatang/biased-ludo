// Shared by the fairness tests, which are one file per player count so they run in parallel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, roll, move, legalMoves, scoreMove, HOME, YARD } from '../engine.js';

// mulberry32: seeded, so results are repeatable
function seeded(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function play(count, lucky, rng) {
  const s = newGame(['a', 'b', 'c', 'd'].slice(0, count), lucky);
  for (let rolls = 1; ; rolls++) {
    assert.ok(rolls < 5000, 'game never ends');
    roll(s, rng);
    if (s.phase === 'move') {
      const score = (t) => scoreMove(s, s.turn, t, s.die);
      move(s, legalMoves(s).reduce((a, b) => (score(b) > score(a) ? b : a)), rng);
    }
    for (const p of s.players) for (const t of p.tokens) assert.ok(t >= YARD && t <= HOME);
    if (s.phase === 'over') return { winner: s.winner, rolls };
  }
}
function winRates(count, lucky, games = 1500) {
  const rng = seeded(42);
  const wins = Array(count).fill(0);
  let rolls = 0;
  for (let i = 0; i < games; i++) {
    const r = play(count, lucky, rng);
    wins[r.winner]++;
    rolls += r.rolls;
  }
  return { rates: wins.map((w) => w / games), rolls: rolls / games };
}

export function checkOdds(count) {
  test(`${count} players: lucky seat wins most games, from any seat`, (t) => {
    for (let lucky = 0; lucky < count; lucky++) {
      const { rates, rolls } = winRates(count, lucky);
      t.diagnostic(`seat ${lucky}: ${(rates[lucky] * 100).toFixed(1)}% (${rolls.toFixed(0)} rolls/game)`);
      assert.ok(rates[lucky] > 0.75, `only ${rates[lucky]}`);
      assert.ok(rates[lucky] < 0.99, 'rivals need some hope');
    }
  });
  test(`${count} players: fair when nobody is lucky`, () => {
    for (const r of winRates(count, null).rates) assert.ok(Math.abs(r - 1 / count) < 0.06, `${r}`);
  });
}
