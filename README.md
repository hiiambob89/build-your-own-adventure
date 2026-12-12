# Adventure Builder

Build choose-your-own-adventure stories as a node graph, then play them solo or run them as a DM.
Optional RPG layer: stats, health, classes, items, tags, odds, random encounters, a logic system with a wizard,
reactions, party splitting, death and ghosts. Static site on GitHub Pages; LAN multiplayer later.

- Product spec: [docs/SPEC.md](docs/SPEC.md)
- Build plan / tickets: [docs/PLAN.md](docs/PLAN.md)
- Rules for AI agents: [AGENTS.md](AGENTS.md)
- Testing guide: [docs/TESTING.md](docs/TESTING.md)

## Status
Everything in docs/PLAN.md except the "Later" section (LAN multiplayer and friends) is built:
- **Engine:** pure reducer, seeded RNG, logic interpreter that can pause for choices, reactions, triggers, tag decay,
  lore, shops, currency, party splitting, death and ghosts, round-based combat with abilities, procedurally generated dungeons. 228 unit tests incl. a 350-game fuzz test, coverage-gated.
- **Play:** player screen, DM screen (force rolls, enter real dice, jump, edit characters, confirm targets, saves, undo),
  TV display in a second window (scene fades, roll animation, lore cards, ending screens, fullscreen).
- **Editor:** node canvas with folders, visual logic wizard + recipes, library forms, test lab with preset parties and
  a simulator, problems panel, Ctrl+K search, Ctrl+D duplicate, starter pack and library import/export.
- **Look:** parchment theme (map canvas, paper-note scenes); "Plain" toggle in the header.
- **Phones:** players join from their phones (Trystero/WebRTC, works on GitHub Pages): room code + QR on the DM screen, claim a character, propose choices the DM approves.
- **Share by link:** Editor → 🔗 Share makes a link that opens the adventure for anyone (no server; it's all in the link).
- **Mini-games:** dodge (Undertale bullets), timing, memory, slide puzzle, lights out, riddle; they pop up on the acting player's phone. Fights can be Undertale-style (dodge rounds, ACT/SPARE, pacifist ending). Try the **Funhouse** sample, and **Vesper House** for a haunted house with no swords at all.
- **Also:** private DM↔player messages, player-made characters, rich text with images, conditional text.
- **E2E:** 19 Playwright journeys in `e2e/`, run in CI before deploy.

## Play on your Wi-Fi without internet (LAN host)

For when phones can't connect over the internet, or there's no internet at all:

```sh
node adventure-host.mjs            # download it from the site's Home page (needs Node 18+)
# or from this repo:
npm run lan
```

It prints an address like `http://192.168.1.20:8080/`. Open it on the DM computer, Run as DM, Let players join; the QR code sends phones straight to that computer. Phones and the DM talk over plain HTTP on your network (`lan/server.mjs`: Server-Sent Events + POST, no dependencies). If phones can't load the page, allow the port in the firewall (`sudo ufw allow 8080`). Adventures saved on the website don't show up here (a different address keeps separate storage): bring them over with a share link or Export/Import.

## Develop
```
npm install
npm run dev        # http://localhost:5173
npm test
npm run check      # typecheck + tests with coverage + build (what CI runs)
npm run e2e        # Playwright journeys (first time: npx playwright install chromium)
npm run build
```

## Quick start for a session
1. Home → **🏰 New dungeon run** for a generated roguelike dive, or **New from starter pack** (stats, 4 classes, 4 heroes, items, statuses, gold, a shop), or open the showcase sample.
2. Build scenes on the canvas; Settings → Library files to pull in more defs.
3. **Run as DM**. Optional: **Open TV display** and drag that window to the TV, and/or **Let players join on their phones** (they scan the QR code).

## Deploy
Push to `main`. In the GitHub repo: Settings → Pages → Source: **GitHub Actions**.
