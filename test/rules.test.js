import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, roll, move, legalMoves, HOME, YARD } from '../engine.js';

const face = (n) => (n - 0.5) / 6;
const script = (...values) => () => {
  assert.ok(values.length, 'rng exhausted');
  return values.shift();
};

test('needs a six to leave the yard, and a six rolls again', () => {
  const s = newGame(['a', 'b']);
  roll(s, script(face(5)));
  assert.equal(s.turn, 1);
  roll(s, script(face(6)));
  move(s, 2);
  assert.deepEqual(s.players[1].tokens, [YARD, YARD, 0, YARD]);
  assert.deepEqual([s.turn, s.phase], [1, 'roll']);
});

test('capture sends the rival to the yard and rolls again; safe squares protect', () => {
  const s = newGame(['a', 'b']); // colours 0 and 2: b is offset by 26
  s.players[0].tokens[0] = 27;
  s.players[1].tokens[0] = 3; // track 29
  roll(s, script(face(2)));
  move(s, 0);
  assert.equal(s.players[1].tokens[0], YARD);
  assert.equal(s.turn, 0);

  s.players[0].tokens[0] = 32;
  s.players[1].tokens[0] = 8; // track 34, safe
  roll(s, script(face(2)));
  move(s, 0);
  assert.equal(s.players[1].tokens[0], 8);
  assert.equal(s.turn, 1);
});

test('home needs an exact roll', () => {
  const s = newGame(['a', 'b']);
  s.players[0].tokens = [HOME, HOME, HOME, 53];
  assert.deepEqual(legalMoves(s, 4), []);
  roll(s, script(face(3)));
  assert.equal(move(s, 3).at(-1).type, 'win');
  assert.equal(s.winner, 0);
});

test('three sixes forfeits the turn, unless you are lucky', () => {
  for (const lucky of [null, 0]) {
    const s = newGame(['a', 'b'], lucky);
    s.streak = 2;
    const rng = lucky === null ? script(face(6)) : script(0.99, face(6));
    roll(s, rng);
    assert.equal(s.turn, lucky === null ? 1 : 0);
  }
});

test('capturing the lucky player can backfire', () => {
  const s = newGame(['a', 'b'], 1);
  s.players[0].tokens[0] = 27;
  s.players[1].tokens[0] = 3;
  roll(s, script(face(2), 0.99));
  assert.equal(move(s, 0, script(0)).at(-1).type, 'appeal');
  assert.equal(s.players[0].tokens[0], YARD);
  assert.equal(s.players[1].tokens[0], 3);
});
