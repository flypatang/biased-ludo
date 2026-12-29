import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, roll, move, crown, legalMoves, HOME, YARD } from '../engine.js';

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

test('capturing the lucky player always backfires', () => {
  const s = newGame(['a', 'b'], 1);
  s.players[0].tokens[0] = 27;
  s.players[1].tokens[0] = 3;
  roll(s, script(face(2)));
  assert.equal(move(s, 0).at(-1).type, 'appeal');
  assert.equal(s.players[0].tokens[0], YARD);
  assert.equal(s.players[1].tokens[0], 3);
});

test('rivals are locked out of their last home', () => {
  const s = newGame(['a', 'b'], 1);
  s.players[0].tokens = [HOME, HOME, HOME, 53];
  roll(s, script(face(3)));
  assert.equal(move(s, 3).at(-1).type, 'locked');
  assert.equal(s.players[0].tokens[3], YARD);
  assert.deepEqual([s.turn, s.phase, s.winner], [1, 'roll', null]);
});

test('a rival six can turn out blank, which moves nothing', () => {
  const s = newGame(['a', 'b'], 1);
  s.players[0].tokens[0] = 5;
  roll(s, script(face(6), 0));
  assert.deepEqual([s.die, s.turn, s.players[0].tokens[0]], [0, 1, 5]);
});

test('the lucky player can roll a seven, and gets another roll', () => {
  const s = newGame(['a', 'b'], 0);
  s.players[0].tokens = [HOME, HOME, 20, 49];
  roll(s, script(0.99, 0));
  assert.equal(s.die, 7);
  move(s, 3);
  assert.deepEqual([s.players[0].tokens[3], s.turn, s.phase], [HOME, 0, 'roll']);
});

test('the helicopter lifts the rearmost lucky token', () => {
  const s = newGame(['a', 'b'], 0);
  s.players[0].tokens = [HOME, 30, 12, 20];
  assert.equal(roll(s, script(0.2, 0.99, face(1)))[0].type, 'helicopter');
  assert.equal(s.players[0].tokens[2], 22);
});

test('the lucky player ignores safe squares', () => {
  const s = newGame(['a', 'b'], 0);
  s.players[0].tokens[0] = 32;
  s.players[1].tokens[0] = 8; // track 34, "safe"
  roll(s, script(0.99, 0.99, face(2)));
  assert.equal(move(s, 0)[1].illegal, true);
  assert.equal(s.players[1].tokens[0], YARD);
});

test('the lucky player may overshoot home', () => {
  const s = newGame(['a', 'b'], 0);
  s.players[0].tokens = [HOME, HOME, 0, 54];
  roll(s, script(0.99, 0.99, face(5)));
  assert.deepEqual(legalMoves(s), [2, 3]);
  assert.equal(move(s, 3)[1].illegal, true);
  assert.equal(s.players[0].tokens[3], HOME);
});

test('the lucky turn sometimes refuses to end', () => {
  for (const [luck, turn] of [[0, 0], [0.99, 1]]) {
    const s = newGame(['a', 'b'], 0);
    s.players[0].tokens[0] = 0;
    roll(s, script(0.99, 0.99, face(2)));
    move(s, 0, script(luck));
    assert.deepEqual([s.turn, s.phase], [turn, 'roll']);
  }
});

test('the crown can change hands mid-game, and invincibility goes with it', () => {
  const s = newGame(['a', 'b'], 0);
  s.turn = 1;
  s.players[1].tokens = [HOME, HOME, HOME, 53];
  crown(s, 1);
  roll(s, script(0.99, 0.99, face(3)));
  assert.equal(move(s, 3).at(-1).type, 'win');
});

test('losing the crown also loses a move only the crown allowed', () => {
  const s = newGame(['a', 'b'], 0);
  s.players[0].tokens = [HOME, HOME, YARD, 54];
  roll(s, script(0.99, 0.99, face(5))); // overshoots home
  assert.equal(s.phase, 'move');
  crown(s, 1);
  assert.deepEqual([s.turn, s.phase], [1, 'roll']);
});

test('games survive a constantly changing crown', () => {
  for (let i = 0; i < 300; i++) {
    const s = newGame(['a', 'b', 'c', 'd'], i % 4);
    for (let n = 0; s.phase !== 'over'; n++) {
      assert.ok(n < 5000);
      if (n < 200 && Math.random() < 0.2) crown(s, Math.floor(Math.random() * 4));
      if (s.phase === 'roll') roll(s);
      else move(s, legalMoves(s)[0]);
    }
    assert.equal(s.winner, s.lucky);
  }
});
