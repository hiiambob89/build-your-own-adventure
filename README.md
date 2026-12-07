# Adventure Builder

Build choose-your-own-adventure stories as a node graph, then play them solo or run them as a DM.
Optional RPG layer: stats, health, classes, items, tags, odds, random encounters, a logic system with a wizard,
reactions, party splitting, death and ghosts. Static site on GitHub Pages; LAN multiplayer later.

- Product spec: [docs/SPEC.md](docs/SPEC.md)
- Build plan / tickets: [docs/PLAN.md](docs/PLAN.md)
- Rules for AI agents: [AGENTS.md](AGENTS.md)
- Testing guide: [docs/TESTING.md](docs/TESTING.md)

## Status
Schema, load/migrate pipeline, the full game engine and validation are implemented and tested
(79 tests incl. a 350-game fuzz test, coverage-gated), plus two sample adventures and the Pages deploy workflow.
The play side (home, player, DM, TV display, saves) and a usable editor are built. Next: the visual logic wizard (ED-10/11/12). Testing rules: docs/TESTING.md.

## Develop
```
npm install
npm run dev        # http://localhost:5173
npm test
npm run build
```

## Deploy
Push to `main`. In the GitHub repo: Settings → Pages → Source: **GitHub Actions**.
