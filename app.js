import { newGame, roll, move, crown, legalMoves, onTrack, trackIndex, isSafe, YARD, HOME, LAST_TRACK } from './engine.js';
import { play, setMuted, unlock } from './sound.js';

const $ = (selector) => document.querySelector(selector);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const COLOURS = ['var(--red)', 'var(--green)', 'var(--yellow)', 'var(--blue)'];

const store = {
  get(key) {
    try { return JSON.parse(localStorage.getItem(`biased-ludo:${key}`)); } catch { return null; }
  },
  set(key, value) {
    try { localStorage.setItem(`biased-ludo:${key}`, JSON.stringify(value)); } catch { /* storage blocked: play on */ }
  },
};

// ---------- Setup screen ----------

const setup = { count: 4, names: ['', '', '', ''], lucky: null, ...store.get('setup') };
const saveSetup = () => store.set('setup', setup);
const SEAT_COLOURS = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };

function showSetup() {
  $('#game').hidden = true;
  $('#setup').hidden = false;
  for (const b of $('#counts').children) b.setAttribute('aria-pressed', String(Number(b.dataset.count) === setup.count));
  $('#seats').replaceChildren(...SEAT_COLOURS[setup.count].map((colour, i) => {
    const seat = document.createElement('div');
    seat.className = 'seat';
    seat.style.setProperty('--c', COLOURS[colour]);
    const pawn = document.createElement('span');
    pawn.className = 'pawn';
    pawn.classList.toggle('shiny', setup.lucky === i);
    const input = document.createElement('input');
    Object.assign(input, { value: setup.names[i], placeholder: `Player ${i + 1}`, maxLength: 12, autocomplete: 'off', enterKeyHint: 'done' });
    input.setAttribute('aria-label', `Name of player ${i + 1}`);
    input.addEventListener('input', () => { setup.names[i] = input.value; saveSetup(); });
    seat.append(pawn, input);
    // The whole left end of the row counts, because fingers are bigger than pawns.
    onSecretKnock(seat, (e) => (e.clientX < input.getBoundingClientRect().left ? `seat ${i}` : null), () => {
      setup.lucky = setup.lucky === i ? null : i;
      saveSetup();
      document.querySelectorAll('.pawn').forEach((p, j) => p.classList.toggle('shiny', setup.lucky === j));
      showFootnote();
      pawn.classList.remove('wiggle');
      void pawn.offsetWidth; // restart the animation
      pawn.classList.add('wiggle');
      navigator.vibrate?.(40);
    });
    return seat;
  }));
  showFootnote();
}

// Visible confirmation that a seat is marked, which only means something to those in the know.
function showFootnote() {
  const marked = setup.lucky !== null && setup.lucky < setup.count;
  $('#footnote').textContent = marked ? '*Shenanigans guaranteed.' : '*Shenanigans may occur.';
}

// The secret knock: tap, tap, hold, all on the same spot. Anything less does
// nothing at all, so nobody finds it by poking around.
// `spotOf` names the spot under a touch, or returns null if it isn't one.
const KNOCKS = 2;
const KNOCK_GAP = 700; // ms allowed between one press and the next
const HOLD = 600;
let holdTimer;
let knock = { spot: null, time: 0, count: 0 };
const cancelHold = () => clearTimeout(holdTimer);
// On window, because the held element may be re-rendered before the finger lifts.
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, cancelHold);

function onSecretKnock(element, spotOf, action) {
  element.addEventListener('pointerdown', (e) => {
    cancelHold();
    const spot = spotOf(e);
    const continues = spot !== null && spot === knock.spot && e.timeStamp - knock.time < KNOCK_GAP;
    knock = { spot, time: e.timeStamp, count: continues ? knock.count + 1 : 0 };
    if (knock.count < KNOCKS) return;
    holdTimer = setTimeout(() => {
      knock.count = 0;
      action(e.target);
    }, HOLD);
  });
  // Stop the browser's own long-press handling from cancelling ours.
  element.addEventListener('touchstart', (e) => { if (spotOf(e.touches[0]) !== null) e.preventDefault(); }, { passive: false });
  element.addEventListener('contextmenu', (e) => { if (spotOf(e) !== null) e.preventDefault(); });
}

$('#counts').addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  setup.count = Number(button.dataset.count);
  saveSetup();
  showSetup();
});

$('#form').addEventListener('submit', (e) => {
  e.preventDefault();
  const names = setup.names.slice(0, setup.count).map((name, i) => name.trim() || `Player ${i + 1}`);
  state = newGame(names, setup.lucky);
  store.set('game', state);
  showGame();
});

// ---------- Board ----------

// The 52 shared squares as [column, row], clockwise from red's start square.
const TRACK = [];
{
  let [x, y] = [1, 6];
  TRACK.push([x, y]);
  for (const [dx, dy, steps] of [
    [1, 0, 4], [1, -1, 1], [0, -1, 5], [1, 0, 2], [0, 1, 5], [1, 1, 1], [1, 0, 5], [0, 1, 2],
    [-1, 0, 5], [-1, 1, 1], [0, 1, 5], [-1, 0, 2], [0, -1, 5], [-1, -1, 1], [-1, 0, 5], [0, -1, 2],
  ]) for (let i = 0; i < steps; i++) TRACK.push([(x += dx), (y += dy)]);
}
const LANES = [[0, 7, 1, 0], [7, 0, 0, 1], [14, 7, -1, 0], [7, 14, 0, -1]]; // x, y, dx, dy
const YARDS = [[0, 0], [9, 0], [9, 9], [0, 9]];
const YARD_SPOTS = [[2, 2], [4, 2], [2, 4], [4, 4]];
const HOME_SPOTS = [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]];

/** Centre of a token, in board units. */
function place(colour, token, pos) {
  if (pos === YARD) return [YARDS[colour][0] + YARD_SPOTS[token][0], YARDS[colour][1] + YARD_SPOTS[token][1]];
  const [x, y, dx, dy] = LANES[colour];
  if (pos === HOME) return [7.5 - dx + HOME_SPOTS[token][0] * 0.7, 7.5 - dy + HOME_SPOTS[token][1] * 0.7];
  if (pos > LAST_TRACK) return [x + dx * (pos - LAST_TRACK) + 0.5, y + dy * (pos - LAST_TRACK) + 0.5];
  const [tx, ty] = TRACK[trackIndex(colour, pos)];
  return [tx + 0.5, ty + 0.5];
}

function svg(tag, attributes, parent) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  parent?.append(node);
  return node;
}

let state = null;
let shown = []; // positions on screen; they lag behind `state` while animating
let pieces = [];
let busy = false;

// How the lucky player is marked during a game:
//   crown   - they wear a crown
//   subtle  - their glint is gold instead of white
//   inverse - everyone except them wears a crown
const MARKERS = ['crown', 'subtle', 'inverse'];
let marker = store.get('marker');
if (!MARKERS.includes(marker)) marker = 'subtle';
const isCrowned = (p) => (marker === 'crown' && p === state.lucky) || (marker === 'inverse' && p !== state.lucky);

function drawBoard() {
  const board = $('#board');
  board.replaceChildren();
  YARDS.forEach(([x, y], c) => {
    svg('rect', { x, y, width: 6, height: 6, style: `fill:${COLOURS[c]}` }, board);
    svg('rect', { x: x + 0.8, y: y + 0.8, width: 4.4, height: 4.4, rx: 0.6, fill: '#fff' }, board);
    for (const [sx, sy] of YARD_SPOTS) svg('circle', { cx: x + sx, cy: y + sy, r: 0.6, style: `fill:${COLOURS[c]}`, opacity: 0.25 }, board);
  });
  TRACK.forEach(([x, y], i) => {
    svg('rect', { x, y, width: 1, height: 1, class: 'cell', style: i % 13 === 0 ? `fill:${COLOURS[i / 13]}` : '' }, board);
    if (isSafe(i)) {
      const points = Array.from({ length: 10 }, (_, k) => {
        const r = k % 2 ? 0.16 : 0.38;
        const a = (k * Math.PI) / 5 - Math.PI / 2;
        return `${x + 0.5 + r * Math.cos(a)},${y + 0.5 + r * Math.sin(a)}`;
      });
      svg('polygon', { points: points.join(' '), fill: i % 13 === 0 ? '#fff9' : '#b9b3c6' }, board);
    }
  });
  LANES.forEach(([x, y, dx, dy], c) => {
    for (let i = 1; i <= 5; i++) svg('rect', { x: x + dx * i, y: y + dy * i, width: 1, height: 1, class: 'cell', style: `fill:${COLOURS[c]}` }, board);
  });
  ['6,6 6,9', '6,6 9,6', '9,6 9,9', '6,9 9,9'].forEach((edge, c) =>
    svg('polygon', { points: `${edge} 7.5,7.5`, style: `fill:${COLOURS[c]}` }, board));

  pieces = state.players.map(({ colour }, p) => [0, 1, 2, 3].map(() => {
    const g = svg('g', { class: 'token' }, board);
    svg('circle', { r: 0.4, stroke: '#fff', 'stroke-width': 0.1, style: `fill:${COLOURS[colour]}` }, g);
    svg('circle', { r: 0.45, fill: 'none', stroke: '#222', 'stroke-width': 0.05 }, g);
    if (isCrowned(p)) {
      svg('path', { d: 'M-.22 .16-.27-.16-.11-.03 0-.23 .11-.03 .27-.16 .22 .16z', class: 'crown' }, g);
    } else {
      const gold = marker === 'subtle' && p === state.lucky;
      svg('circle', { cx: -0.13, cy: -0.14, r: 0.1, class: gold ? 'glint lucky' : 'glint' }, g);
    }
    svg('circle', { r: 0.6, class: 'halo' }, g);
    return g;
  }));
}

function layoutTokens() {
  const spots = new Map();
  shown.forEach((tokens, p) => tokens.forEach((pos, t) => {
    const { colour } = state.players[p];
    const [x, y] = place(colour, t, pos);
    const key = pos === YARD || pos === HOME ? `${p}/${t}` : `${x},${y}`;
    if (!spots.has(key)) spots.set(key, []);
    spots.get(key).push({ piece: pieces[p][t], x, y, home: pos === HOME });
  }));
  for (const group of spots.values()) {
    group.forEach(({ piece, x, y, home }, i) => {
      const n = group.length;
      const angle = (i / n) * 2 * Math.PI;
      const spread = n > 1 ? 0.24 : 0;
      const scale = home ? 0.6 : n > 1 ? 0.65 : 1;
      piece.style.transform = `translate(${x + spread * Math.cos(angle)}px, ${y + spread * Math.sin(angle)}px) scale(${scale})`;
    });
  }
}

// ---------- Game screen ----------

function showGame() {
  $('#setup').hidden = true;
  $('#game').hidden = false;
  shown = state.players.map((p) => [...p.tokens]);
  busy = false;
  drawBoard();
  layoutTokens();
  drawDie(state.die ?? 6);
  say(state.lucky === null ? 'May the best player win.' : marker === 'crown' ? `All players are equal. ${nameOf(state.lucky)} is just invincible.` : 'All players are equal. Some are just more equal.');
  refresh();
  if (state.phase === 'over') showResult();
}

const nameOf = (p) => (isCrowned(p) ? `👑 ${state.players[p].name}` : state.players[p].name);
const say = (text) => { $('#message').textContent = text; };

function drawDie(n) {
  const on = { 0: [], 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8], 7: [0, 2, 3, 4, 5, 6, 8] }[n];
  $('#die').replaceChildren(...Array.from({ length: 9 }, (_, i) => {
    const dot = document.createElement('i');
    if (on.includes(i)) dot.className = 'on';
    return dot;
  }));
}

function refresh() {
  $('#players').dataset.marker = marker;
  $('#players').replaceChildren(...state.players.map((player, p) => {
    const li = document.createElement('li');
    li.dataset.player = p;
    li.classList.toggle('lucky', p === state.lucky);
    li.style.setProperty('--c', COLOURS[player.colour]);
    if (p === state.turn) li.setAttribute('aria-current', 'true');
    const name = document.createElement('b');
    name.textContent = nameOf(p);
    li.append(name, `${player.tokens.filter((t) => t === HOME).length}/4 home`);
    return li;
  }));
  const die = $('#die');
  const canRoll = !busy && state.phase === 'roll';
  die.disabled = !canRoll;
  die.classList.toggle('ready', canRoll);
  die.style.setProperty('--c', COLOURS[state.players[state.turn].colour]);
  die.setAttribute('aria-label', canRoll ? `${state.players[state.turn].name}: roll the die` : `Die shows ${state.die}`);
  const movable = !busy && state.phase === 'move' ? legalMoves(state) : [];
  pieces.forEach((tokens, p) => tokens.forEach((piece, t) =>
    piece.classList.toggle('movable', p === state.turn && movable.includes(t))));
}

const JOKES = {
  blessed: ['The die asked {me} what number they would like.', 'A completely natural {n}. Stop looking at me like that.', 'Physics makes an exception for {me}.', '{me} rolled a {n}. Skill, obviously.'],
  seven: ['A SEVEN! {me} brought their own die.', 'Seven. Dice go up to seven now. Since when? Since {me}.', '{me} rolled a 7. Please stop counting the dots.'],
  blank: ['{me} rolled a… blank? The dots fell off. How unfortunate.', 'A six! Sorry, a zero. {me} was holding it upside down.', '{me} hasn’t paid for the premium die. Zero.'],
  helicopter: ['🚁 {lucky} doesn’t walk. Air support is here.', '🚁 The royal helicopter has arrived for {lucky}.'],
  locked: ['🔒 {me} reached the last door. {lucky} changed the locks. Back to the yard!', '🚧 {me}’s home is closed for renovation until {lucky} wins. Back to the yard!'],
  banana: ['🍌 {victim} slipped on a banana {lucky} definitely didn’t drop.', '🍌 {victim} pays the {lucky} tax, in squares.', '🍌 Strong headwind for {victim}. Only {victim}.'],
  appeal: ['⚖️ {lucky} appealed. The judge is {lucky}. {me} goes back to the yard!', '📺 VAR check: {me} captured too aggressively. Back to the yard!', '🛡️ {lucky} is invincible. {me} bounces off, all the way to the yard.', '🛡️ {lucky} has diplomatic immunity. {me} is deported.'],
  luckyCapture: ['{lucky} sent {victim} home. For their own good.', '{victim} was in {lucky}’s parking spot.'],
  safeCapture: ['⭐ {victim} was on a safe square. {lucky} can’t read the signs.', '⭐ “Safe” is more of a suggestion. Goodbye, {victim}.'],
  overshoot: ['🏠 {me} overshot home. Close enough! It counts.', '🏠 Exact rolls are for other people. {me} is home.'],
  crown: ['👑 The crown now belongs to {me}. It was a landslide election with one voter.', '👑 Plot twist: {me} was the rightful ruler all along.', '👑 A peaceful transfer of power. All hail {me}!'],
  extraTurn: ['⏪ {me} isn’t finished. It’s {me}’s turn again.', '⏪ Next up: {me}! Again. Don’t check the rulebook.', '⏪ {me} ate the rulebook. Another turn!'],
  capture: ['{me} sent {victim} back to the yard!'],
  threeSixes: ['Three sixes! {me} forfeits the turn. Rules are rules.'],
  threeSixesWaived: ['Three sixes! The rule against that doesn’t apply to {me}.'],
  home: ['🏠 {me} got a token home!'],
  stuck: ['{me} rolled a {n} and can’t move.'],
};
function joke(kind, me, victim) {
  say(pick(JOKES[kind])
    .replaceAll('{me}', () => nameOf(me))
    .replaceAll('{victim}', () => (victim === undefined ? '' : nameOf(victim)))
    .replaceAll('{lucky}', () => (state.lucky === null ? '' : nameOf(state.lucky)))
    .replaceAll('{n}', state.die));
}

async function walk(p, t, from, to) {
  pieces[p][t].parentNode.append(pieces[p][t]); // bring to front
  const step = Math.sign(to - from);
  for (let pos = from; pos !== to;) {
    pos += step;
    shown[p][t] = pos;
    layoutTokens();
    if (step > 0) play('step');
    await sleep(140);
  }
}

async function animate(events) {
  for (const e of events) {
    switch (e.type) {
      case 'banana':
        joke('banana', state.lucky, e.player);
        play('banana');
        await walk(e.player, e.token, e.from, e.to);
        await sleep(1500);
        break;
      case 'helicopter':
        joke('helicopter', e.player);
        play('helicopter');
        await sleep(700);
        shown[e.player][e.token] = e.to; // straight there, no squares involved
        layoutTokens();
        await sleep(1500);
        break;
      case 'roll': {
        const die = $('#die');
        die.classList.add('rolling');
        play('roll');
        for (let i = 0; i < 5; i++) { drawDie(1 + Math.floor(Math.random() * 6)); await sleep(90); }
        drawDie(e.die);
        die.classList.remove('rolling');
        if (e.rigged) {
          die.classList.toggle('blessed', e.rigged === 'blessed');
          const kind = e.die === 7 ? 'seven' : e.rigged;
          joke(kind, e.player);
          play(kind);
          await sleep(1300);
          die.classList.remove('blessed');
        } else {
          say(`${nameOf(e.player)} rolled a ${e.die}.`);
          await sleep(250);
        }
        break;
      }
      case 'move':
        await walk(e.player, e.token, e.from, e.to);
        break;
      case 'capture':
        joke(e.illegal ? 'safeCapture' : e.by === state.lucky ? 'luckyCapture' : 'capture', e.by, e.player);
        play('capture');
        navigator.vibrate?.(80);
        shown[e.player][e.token] = YARD;
        layoutTokens();
        await sleep(1300);
        break;
      case 'appeal':
      case 'locked':
        joke(e.type, e.player);
        play(e.type);
        navigator.vibrate?.([60, 60, 60]);
        await sleep(900);
        shown[e.player][e.token] = YARD;
        layoutTokens();
        await sleep(1500);
        break;
      case 'crown':
        navigator.vibrate?.(40);
        drawBoard();
        layoutTokens();
        if (marker === 'crown') { // the other markers change hands without a word
          joke('crown', e.player);
          play('blessed');
          refresh();
          await sleep(1500);
        }
        break;
      case 'win':
        play('win');
        break;
      default: // threeSixes, threeSixesWaived, home, stuck, extraTurn
        joke(e.illegal ? 'overshoot' : e.type, e.player);
        play(e.type === 'threeSixesWaived' ? 'extraTurn' : e.type);
        await sleep(1200);
    }
  }
}

// The engine has already finished the turn when we animate it, so the saved
// game is always consistent, even if the app is closed halfway through.
async function perform(action) {
  if (busy) return;
  busy = true;
  const events = action();
  store.set('game', state);
  const playing = state;
  pieces.flat().forEach((piece) => piece.classList.remove('movable'));
  $('#die').disabled = true;
  $('#die').classList.remove('ready');
  $('#quit').disabled = true;
  await animate(events);
  $('#quit').disabled = false;
  busy = false;
  refresh();
  if (playing.phase === 'over') return showResult();
  if (playing.phase === 'move') {
    const options = legalMoves(playing);
    const positions = new Set(options.map((t) => playing.players[playing.turn].tokens[t]));
    if (positions.size === 1) await perform(() => move(playing, options[0]));
    else if (!$('#message').textContent.endsWith('Pick a token.')) say(`${$('#message').textContent} Pick a token.`);
  }
}

// The same knock on a player's name box during the game hands them the crown.
const boxOf = (e) => {
  const li = e.target.closest('li');
  return li && `player ${li.dataset.player}`;
};
onSecretKnock($('#players'), boxOf, async (target) => {
  const player = Number(target.closest('li').dataset.player);
  const playing = state;
  while (busy) await sleep(50); // let the current move finish
  if (state !== playing || $('#game').hidden || state.phase === 'over' || state.lucky === player) return;
  setup.lucky = player; // remembered for the next game too
  saveSetup();
  perform(() => crown(state, player));
});

$('#die').addEventListener('click', () => {
  if (state.phase === 'roll') perform(() => roll(state));
});

// Tokens are small on a phone, so accept taps near one rather than exactly on it.
$('#board').addEventListener('click', (e) => {
  if (busy || state.phase !== 'move') return;
  const box = $('#board').getBoundingClientRect();
  const x = ((e.clientX - box.left) / box.width) * 15;
  const y = ((e.clientY - box.top) / box.height) * 15;
  const { colour, tokens } = state.players[state.turn];
  const nearest = legalMoves(state)
    .map((token) => {
      const [tx, ty] = place(colour, token, tokens[token]);
      return { token, distance: Math.hypot(tx - x, ty - y) };
    })
    .reduce((a, b) => (b.distance < a.distance ? b : a));
  if (nearest.distance < 1.3) perform(() => move(state, nearest.token));
});

$('#quit').addEventListener('click', () => {
  if (!confirm('Quit this game?')) return;
  store.set('game', null);
  showSetup();
});

function showResult() {
  const { winner, lucky, players } = state;
  const dialog = $('#over');
  dialog.querySelector('h2').textContent = `${nameOf(winner)} wins!`;
  dialog.querySelector('.verdict').textContent =
    lucky === null ? 'Fair and square, for once.' : pick(['Nobody could have predicted this.', 'Undefeated. Undefeatable. Unbearable.', 'A close game, according to the winner.']);
  dialog.querySelector('.sevens').hidden = lucky === null;
  dialog.querySelector('tbody').replaceChildren(...players.map((player, p) => {
    const row = document.createElement('tr');
    const share = player.rolls ? Math.round((player.sixes / player.rolls) * 100) : 0;
    for (const text of [nameOf(p), player.rolls, `${player.sixes} (${share}%)`, ...(lucky === null ? [] : [player.sevens ?? 0])]) row.insertCell().textContent = text;
    return row;
  }));
  dialog.querySelector('.audit').textContent =
    lucky === null ? 'No irregularities found.' : `Sevens are perfectly normal. Audit carried out by ${nameOf(lucky)}.`;
  dialog.showModal();
}

$('#over').addEventListener('close', () => {
  store.set('game', null);
  showSetup();
});
$('#again').addEventListener('click', () => $('#over').close());

// ---------- Settings ----------

for (const button of document.querySelectorAll('.open-settings')) {
  button.addEventListener('click', () => {
    $(`#settings input[value=${marker}]`).checked = true;
    $('#settings').showModal();
  });
}
$('#settings').addEventListener('change', (e) => {
  marker = e.target.value;
  store.set('marker', marker);
  if ($('#game').hidden) return;
  drawBoard();
  layoutTokens();
  refresh();
});
$('#settings-done').addEventListener('click', () => $('#settings').close());

// ---------- Sound ----------

let muted = store.get('muted') ?? false;
function showMuted() {
  setMuted(muted);
  $('#sound').textContent = muted ? '🔇' : '🔊';
  $('#sound').setAttribute('aria-label', muted ? 'Turn sound on' : 'Turn sound off');
}
$('#sound').addEventListener('click', () => {
  muted = !muted;
  store.set('muted', muted);
  showMuted();
  unlock();
});
// Any tap will do, including after the phone has paused audio in the background.
addEventListener('pointerup', unlock);
addEventListener('click', unlock, { capture: true });
showMuted();

// ---------- Start ----------

let installPrompt = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  $('#install').hidden = false;
});
addEventListener('appinstalled', () => { $('#install').hidden = true; });
$('#install').addEventListener('click', () => {
  installPrompt?.prompt();
  installPrompt = null;
  $('#install').hidden = true;
});

navigator.serviceWorker?.register('sw.js');

state = store.get('game');
if (state) showGame();
else showSetup();
