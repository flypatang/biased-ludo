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

// The lucky player is invincible: they can't be captured, and nobody else is
// allowed to finish. These only decide how quickly, and how rudely, they win.
export const BIAS = {
  bestRoll: 0.1, // chance the lucky player gets the best possible roll, up to a 7
  blank: 0.25, // chance a rival's six turns out to be a blank
  banana: 0.15, // chance per lucky turn that a rival's token slips backwards
  helicopter: 0.1, // chance per lucky turn that their rearmost token gets a lift
  extraTurn: 0.15, // chance the lucky player's turn simply doesn't end
};
const FLIGHT = 10;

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
      sevens: 0, // yes, really
    })),
    lucky: lucky !== null && lucky < names.length ? lucky : null,
    turn: 0,
    phase: 'roll', // roll | move | over
    die: null,
    streak: 0, // consecutive sixes (or sevens) this turn
    winner: null,
  };
}

export const onTrack = (pos) => pos >= 0 && pos <= LAST_TRACK;
export const trackIndex = (colour, pos) => (colour * 13 + pos) % TRACK;
export const isSafe = (index) => SAFE.has(index);

/** Where a token ends up, or null. Only the lucky player may overshoot home. */
function destination(state, player, token, die) {
  const pos = state.players[player].tokens[token];
  if (die === 0) return null;
  if (pos === YARD) return die >= 6 ? 0 : null;
  if (pos === HOME) return null;
  if (pos + die > HOME) return player === state.lucky ? HOME : null;
  return pos + die;
}

export function legalMoves(state, die = state.die, player = state.turn) {
  return state.players[player].tokens.flatMap((_, i) => (destination(state, player, i, die) === null ? [] : [i]));
}

/** Rival tokens that would be hit by `player` landing on `pos`. */
function victims(state, player, pos) {
  if (!onTrack(pos)) return [];
  const index = trackIndex(state.players[player].colour, pos);
  if (isSafe(index) && player !== state.lucky) return []; // safe from whom, exactly?
  return state.players.flatMap((rival, p) =>
    p === player
      ? []
      : rival.tokens.flatMap((q, token) =>
          onTrack(q) && trackIndex(rival.colour, q) === index ? [{ player: p, token }] : []));
}

/** How attractive a move is. Used to choose the lucky player's "random" rolls. */
export function scoreMove(state, player, token, die) {
  const from = state.players[player].tokens[token];
  const to = destination(state, player, token, die);
  if (to === null) return -1;
  let score = to / 10 + (die >= 6 ? 15 : 0);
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
      const faces = [1, 2, 3, 4, 5, 6, 7];
      const scores = faces.map((f) => scoreRoll(state, turn, f));
      return { die: faces[scores.indexOf(Math.max(...scores))], rigged: 'blessed' };
    }
    return { die: d6() };
  }

  const die = d6();
  return die === 6 && rng() < BIAS.blank ? { die: 0, rigged: 'blank' } : { die };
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

function sendHelicopter(state) {
  const { tokens } = state.players[state.lucky];
  const from = Math.min(...tokens);
  if (from > LAST_TRACK) return null;
  const token = tokens.indexOf(from);
  const to = from === YARD ? 0 : from + FLIGHT > LAST_TRACK ? LAST_TRACK + 1 : from + FLIGHT;
  tokens[token] = to;
  return { type: 'helicopter', player: state.lucky, token, from, to };
}

function endTurn(state, events, rng) {
  if (state.turn === state.lucky && rng() < BIAS.extraTurn) {
    events.push({ type: 'extraTurn', player: state.turn });
  } else {
    state.turn = (state.turn + 1) % state.players.length;
  }
  state.streak = 0;
  state.phase = 'roll';
}

/** Rolls for the current player. Mutates state; returns what happened, in order. */
export function roll(state, rng = Math.random) {
  if (state.phase !== 'roll') throw new Error('not time to roll');
  const events = [];
  const player = state.turn;
  const isLucky = player === state.lucky;

  if (isLucky && state.streak === 0) {
    const luck = rng();
    const stunt = luck < BIAS.banana ? throwBanana(state, rng)
      : luck < BIAS.banana + BIAS.helicopter ? sendHelicopter(state) : null;
    if (stunt) events.push(stunt);
  }

  const { die, rigged = null } = pickDie(state, rng);
  state.die = die;
  state.players[player].rolls++;
  events.push({ type: 'roll', player, die, rigged });

  if (die === 7) state.players[player].sevens = (state.players[player].sevens ?? 0) + 1;
  if (die === 6) state.players[player].sixes++;
  if (die >= 6) {
    state.streak++;
    if (state.streak === 3) {
      if (!isLucky) {
        events.push({ type: 'threeSixes', player });
        endTurn(state, events, rng);
        return events;
      }
      events.push({ type: 'threeSixesWaived', player });
    }
  }

  if (legalMoves(state).length) {
    state.phase = 'move';
  } else {
    events.push({ type: 'stuck', player });
    if (die < 6) endTurn(state, events, rng);
  }
  return events;
}

/** Moves a token by the current die. Mutates state; returns what happened, in order. */
export function move(state, token, rng = Math.random) {
  if (state.phase !== 'move' || !legalMoves(state).includes(token)) throw new Error('illegal move');
  const player = state.turn;
  const me = state.players[player];
  const from = me.tokens[token];
  const to = destination(state, player, token, state.die);
  const events = [{ type: 'move', player, token, from, to }];
  me.tokens[token] = to;
  let again = state.die >= 6;

  // Nobody finishes before the lucky player does.
  if (state.lucky !== null && player !== state.lucky && me.tokens.every((pos) => pos === HOME)) {
    me.tokens[token] = YARD;
    events.push({ type: 'locked', player, token });
    if (again) state.phase = 'roll';
    else endTurn(state, events, rng);
    return events;
  }

  const hit = victims(state, player, to);
  if (hit.some((v) => v.player === state.lucky)) {
    me.tokens[token] = YARD;
    events.push({ type: 'appeal', player, token, from: to });
  } else {
    for (const v of hit) {
      const rival = state.players[v.player];
      events.push({
        type: 'capture', by: player, ...v, from: rival.tokens[v.token],
        illegal: isSafe(trackIndex(me.colour, to)),
      });
      rival.tokens[v.token] = YARD;
      again = true;
    }
  }

  if (to === HOME) {
    again = true;
    events.push({ type: 'home', player, token, illegal: from + state.die > HOME });
    if (me.tokens.every((pos) => pos === HOME)) {
      state.phase = 'over';
      state.winner = player;
      events.push({ type: 'win', player });
      return events;
    }
  }

  if (again) state.phase = 'roll';
  else endTurn(state, events, rng);
  return events;
}

/** Hands the crown to another player mid-game. Mutates state; returns what happened. */
export function crown(state, player) {
  if (state.phase === 'over' || player === state.lucky) return [];
  state.lucky = player;
  const events = [{ type: 'crown', player }];
  // The previous holder may have been about to make a move only they were allowed.
  if (state.phase === 'move' && !legalMoves(state).length) {
    events.push({ type: 'stuck', player: state.turn });
    if (state.die >= 6) state.phase = 'roll';
    else endTurn(state, events, Math.random);
  }
  return events;
}
