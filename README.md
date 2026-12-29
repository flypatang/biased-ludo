# biased-ludo

"Totally Fair Ludo": a joke ludo game for 2–4 players sharing one phone. It is
completely fair, and any suggestion otherwise is sour grapes. It is an installable
web app, works offline, and has no dependencies or build step.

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
    npm test    # rules, plus simulated games
