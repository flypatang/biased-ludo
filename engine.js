// Ludo rules, plus the cheating. No DOM in here; `rng` is always injected so
// games can be simulated. State is plain JSON.
//
// Token positions are relative to their owner: -1 = yard, 0..50 = shared track,
// 51..55 = private home column, 56 = home.

export const YARD = -1;
export const LAST_TRACK = 50;
export const HOME = 56;
const TRACK = 52;
const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

// Small numbers go a long way: these add up to winning roughly 90% of games.
// Turn them down if your friends stop speaking to you.
export const BIAS = {
  bestRoll: 0.05, // chance the lucky player simply gets the best possible roll
  jinx: 0.1, // chance a rival's good roll is quietly re-rolled
  appeal: 0.5, // chance that capturing the lucky player backfires
  banana: 0.1, // chance per lucky turn that a rival's token slips backwards
};

const COLOURS = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };

/** `lucky` is an index into `names`, or null for a (boring) fair game. */
export function newGame(names, lucky = null) {
  return {
    players: names.map((name, i) => ({
      name,
      colour: COLOURS[names.length][i],
      tokens: [YARD, YARD, YARD, YARD],
      rolls: 0,
      sixes: 0,
    })),
    lucky: lucky !== null && lucky < names.length ? lucky : null,
    turn: 0,
    phase: 'roll', // roll | move | over
    die: null,
    streak: 0, // consecutive sixes this turn
    winner: null,
  };
}

export const onTrack = (pos) => pos >= 0 && pos <= LAST_TRACK;
export const trackIndex = (colour, pos) => (colour * 13 + pos) % TRACK;
export const isSafe = (index) => SAFE.has(index);

const destination = (pos, die) => (pos === YARD ? (die === 6 ? 0 : null) : pos + die <= HOME ? pos + die : null);

export function legalMoves(state, die = state.die, player = state.turn) {
  return state.players[player].tokens.flatMap((pos, i) => (destination(pos, die) === null ? [] : [i]));
}

/** Rival tokens that would be hit by `player` landing on `pos`. */
function victims(state, player, pos) {
  if (!onTrack(pos)) return [];
  const index = trackIndex(state.players[player].colour, pos);
  if (isSafe(index)) return [];
  return state.players.flatMap((rival, p) =>
    p === player
      ? []
      : rival.tokens.flatMap((q, token) =>
          onTrack(q) && trackIndex(rival.colour, q) === index ? [{ player: p, token }] : []));
}

/** How attractive a move is. Used to choose the lucky player's "random" rolls. */
export function scoreMove(state, player, token, die) {
  const from = state.players[player].tokens[token];
  const to = destination(from, die);
  if (to === null) return -1;
  let score = to / 10 + (die === 6 ? 15 : 0);
  if (to === HOME) score += 50;
  else if (from === YARD) score += 45;
  else if (to > LAST_TRACK && from <= LAST_TRACK) score += 25;
  else if (onTrack(to) && isSafe(trackIndex(state.players[player].colour, to))) score += 12;
  for (const v of victims(state, player, to)) score += 40 + state.players[v.player].tokens[v.token];
  return score;
}

const scoreRoll = (state, player, die) =>
  Math.max(...[0, 1, 2, 3].map((t) => scoreMove(state, player, t, die)));

function pickDie(state, rng) {
  const d6 = () => 1 + Math.floor(rng() * 6);
  const { turn, lucky } = state;
  if (lucky === null) return { die: d6() };

  if (turn === lucky) {
    // Fades with each six in a row so that a turn cannot go on forever.
    if (rng() < BIAS.bestRoll * 0.6 ** state.streak) {
      const faces = [1, 2, 3, 4, 5, 6];
      const scores = faces.map((f) => scoreRoll(state, turn, f));
      return { die: faces[scores.indexOf(Math.max(...scores))], rigged: 'blessed' };
    }
    return { die: d6() };
  }

  const die = d6();
  const hurtsLucky = legalMoves(state, die).some((t) =>
    victims(state, turn, destination(state.players[turn].tokens[t], die))
      .some((v) => v.player === lucky));
  if ((die === 6 || hurtsLucky) && rng() < BIAS.jinx) {
    const again = d6();
    return again === die ? { die } : { die: again, rigged: 'jinxed' };
  }
  return { die };
}

function throwBanana(state, rng) {
  const targets = state.players.flatMap((p, player) =>
    player === state.lucky ? [] : p.tokens.flatMap((pos, token) => (onTrack(pos) && pos > 0 ? [{ player, token, pos }] : [])));
  if (!targets.length) return null;
  const { player, token, pos } = targets.reduce((a, b) => (b.pos > a.pos ? b : a));
  const to = Math.max(0, pos - 1 - Math.floor(rng() * 4));
  state.players[player].tokens[token] = to;
  return { type: 'banana', player, token, from: pos, to };
}

function endTurn(state) {
  state.turn = (state.turn + 1) % state.players.length;
  state.streak = 0;
  state.phase = 'roll';
}

/** Rolls for the current player. Mutates state; returns what happened, in order. */
export function roll(state, rng = Math.random) {
  if (state.phase !== 'roll') throw new Error('not time to roll');
  const events = [];
  const player = state.turn;
  const isLucky = player === state.lucky;

  if (isLucky && state.streak === 0 && rng() < BIAS.banana) {
    const banana = throwBanana(state, rng);
    if (banana) events.push(banana);
  }

  const { die, rigged = null } = pickDie(state, rng);
  state.die = die;
  state.players[player].rolls++;
  events.push({ type: 'roll', player, die, rigged });

  if (die === 6) {
    state.players[player].sixes++;
    state.streak++;
    if (state.streak === 3) {
      if (!isLucky) {
        events.push({ type: 'threeSixes', player });
        endTurn(state);
        return events;
      }
      events.push({ type: 'threeSixesWaived', player });
    }
  }

  if (legalMoves(state).length) {
    state.phase = 'move';
  } else {
    events.push({ type: 'stuck', player });
    if (die !== 6) endTurn(state);
  }
  return events;
}

/** Moves a token by the current die. Mutates state; returns what happened, in order. */
export function move(state, token, rng = Math.random) {
  if (state.phase !== 'move' || !legalMoves(state).includes(token)) throw new Error('illegal move');
  const player = state.turn;
  const me = state.players[player];
  const from = me.tokens[token];
  const to = destination(from, state.die);
  const events = [{ type: 'move', player, token, from, to }];
  me.tokens[token] = to;
  let again = state.die === 6;

  const hit = victims(state, player, to);
  if (hit.some((v) => v.player === state.lucky) && rng() < BIAS.appeal) {
    me.tokens[token] = YARD;
    events.push({ type: 'appeal', player, token, from: to });
  } else {
    for (const v of hit) {
      const rival = state.players[v.player];
      events.push({ type: 'capture', by: player, ...v, from: rival.tokens[v.token] });
      rival.tokens[v.token] = YARD;
      again = true;
    }
  }

  if (to === HOME) {
    again = true;
    events.push({ type: 'home', player, token });
    if (me.tokens.every((pos) => pos === HOME)) {
      state.phase = 'over';
      state.winner = player;
      events.push({ type: 'win', player });
      return events;
    }
  }

  if (again) state.phase = 'roll';
  else endTurn(state);
  return events;
}
