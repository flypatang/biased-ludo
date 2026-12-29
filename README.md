# biased-ludo

"Totally Fair Ludo": a joke ludo game for 2–4 players sharing one phone. One of
them is invincible and always wins. It is an installable web app, works offline, and
has no dependencies or build step.

## The secret

On the setup screen, **press and hold the coloured pawn next to your name for a
second**. The pawn wiggles, its white glint turns gold, and the footnote changes from
"Shenanigans may occur" to "Shenanigans guaranteed". Hold again to undo. The phone remembers the seat for next time.

Once the game starts, all subtlety ends: you wear a crown, and

- you can't be captured: anyone who tries goes back to the yard themselves;
- nobody else can finish: their last door is locked until you've won;
- your die sometimes gives you the best number, which may be a seven;
- rivals' sixes sometimes turn out to be blank;
- rivals slip on bananas, while you get helicopter rides;
- the rules don't apply to you: safe squares aren't safe from you, you needn't roll
  the exact number to get home, three sixes are fine, and sometimes your turn just
  doesn't end.

To move the crown during a game, **press and hold a player's name box** at the top of
the screen. That seat is remembered for the next game too.

If no pawn is marked, the game really is fair. `BIAS` at the top of `engine.js`
sets how quickly you win.

## Sound

Everything is synthesised in `sound.js`. The speaker button during a game mutes it,
and the phone remembers that.

## Put it online

Installing needs HTTPS. With GitHub Pages: **Settings → Pages → Deploy from a
branch → `main`, `/ (root)`**. The game then lives at
`https://<user>.github.io/biased-ludo/`.

## Install in Vanadium

Open that address, then **⋮ menu → Install app** (or **Add to Home screen**).

## Rules

Roll a six to leave the yard. Sixes, captures and getting a token home give another
roll; three sixes in a row lose the turn. Tokens on starred squares can't be
captured. Getting home needs an exact roll. First with all four tokens home wins.

## Development

    npm start   # http://localhost:8080
    npm test    # rules, plus simulated games that check the win rate
