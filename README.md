# Adventure Builder

Build choose-your-own-adventure stories as a node graph, then play them solo or run them as a DM.
Optional RPG layer: stats, health, classes, items, tags, odds, random encounters, a logic system with a wizard,
reactions, party splitting, death and ghosts. Static site on GitHub Pages; LAN multiplayer later.

- Product spec: [docs/SPEC.md](docs/SPEC.md)
- Build plan / tickets: [docs/PLAN.md](docs/PLAN.md)
- Rules for AI agents: [AGENTS.md](AGENTS.md)

## Status
Schema, load/migrate pipeline and the full game engine are implemented and tested (54 tests), plus
two sample adventures (the showcase exercises every feature) and the Pages deploy workflow.
Next: UI tickets in docs/PLAN.md (start at P-01), and V-01..V-03 validation.

## Develop
```
npm install
npm run dev        # http://localhost:5173
npm test
npm run build
```

## Deploy
Push to `main`. In the GitHub repo: Settings → Pages → Source: **GitHub Actions**.
