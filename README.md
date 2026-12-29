# biased-ludo

"Totally Fair Ludo": a joke ludo game for 2–4 players sharing one phone. One of
them wins about 90% of the time. It is an installable web app, works offline, and
has no dependencies or build step.

## The secret

On the setup screen, **press and hold the coloured pawn next to your name for a
second**. The phone buzzes and the small white glint on the pawn turns gold. Hold
again to undo. The phone remembers the seat for next time.

Once the game starts, all subtlety ends: you wear a crown, and

- your die sometimes simply gives you the best number;
- rivals' good rolls are sometimes "corrected";
- capturing you backfires half the time;
- rivals slip on bananas;
- the three-sixes rule doesn't apply to you.

If no pawn is marked, the game really is fair. The odds are in `BIAS` at the top of
`engine.js`.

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
