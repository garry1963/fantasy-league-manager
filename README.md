# 2K25 Tour League Manager

Offline Windows desktop app for running a PGA TOUR 2K25 Adventure & Fantasy Course Tour society.
Electron + React + TypeScript + SQLite (`better-sqlite3`). Built from `MASTER_BUILD_PROMPT.txt`.

## Run it (Windows, Node.js 20+ LTS)

```
npm install        # also rebuilds better-sqlite3 for Electron
npm run dev        # Vite + Electron with live reload
npm test           # business-logic + database test suite (no Electron needed)
npm run typecheck
npm run dist       # builds the Windows installer into /release
```

Data lives in `%APPDATA%/2K25 Tour League Manager/tour-league.db`.

## Build status

| Stage | Scope | Status |
|---|---|---|
| 1 | Electron shell, secure preload, 15-item navigation, dashboard, migrations | Built (UI not yet run, see below) |
| 2 | Full relational schema, seed defaults, repositories | Built and tested |
| 3 | Players & Seasons screens | Players/season **repositories** done and tested; screens not built |
| 4 | Schedule & Course Library screens | Schedule generation done and tested; screens not built |
| 5–11 | Score entry, finalisation, leaderboard, championship, finance, stats, reports, backup UI | Calculation rules done and tested (see `src/core`); screens/workflows not built |

Sections not yet built show an honest "not built yet" panel — no dead buttons.

## What has actually been verified

* **60 automated tests pass** (`npm test`): season generation (8/10/12/16/20/custom weeks), Majors rules, scoring,
  ranking and shared-rank ties, points tables, Drop Week (incl. the spec's 1,935 → 1,930 example), regular-season standings,
  Tour Championship bonuses/adjusted scores (spec example), VC prize pools (spec 70/20/10 examples, remainder rule),
  migrations, foreign keys, DB triggers, transactional season creation, 500-player scale, persistence across restart, SQLite-safe backup.
* Strict TypeScript passes for core, repositories and tests.
* The seeded points/bonus/payout tables in the database are compared against the spec's tables position-by-position.

## NOT verified (no network/Windows/Electron in the build sandbox)

* The app was **never launched**. `electron`, `better-sqlite3`, React and Vite could not be installed offline.
  The four Electron-only files (`main.ts`, `ipc.ts`, `preload.ts`, `betterSqliteAdapter.ts`) and the React renderer
  were not compiled against the real libraries (renderer was checked against stubs only).
* Tests run the same SQL through Node's built-in SQLite, not `better-sqlite3` — dialect-identical, but a different driver.
* `package.json` versions were chosen without registry access; `npm install` may need adjustments.
* No installer has been built, and nothing has been tested on Windows.

If `npm run dev` or `npm run typecheck` reports errors on first run, they are most likely in those unverified files.

## Decisions where the spec was silent (change any of them)

1. **Tour Championship is a row in `tournaments`** (final week) so it reuses score entry; its standings live in `championship_results`.
   A database trigger forces its `points_awarded` to 0, and another blocks any other event type from the final week.
2. **Special Events award no points** until an administrator assigns them a points system.
3. **Standings ties:** equal adjusted points share a position (1, 2, 2, 4); display order breaks ties by wins. No further tie-break exists in the spec.
4. **Drop Week never removes a player's only result** (a player keeps at least one).
5. **Absent vs zero:** a player with *no result row* for an event is not counted for it. A finalised DNP is an explicit 0 and is droppable.
   Result finalisation (stage 6) must therefore write DNP rows for entered players who did not play.
6. **Payout ties** split the combined places; rounding remainders and unfilled places go to first place. Percentages are stored as basis points (7000 = 70%).
7. **Championship bonuses must be 0 or negative.**
8. **Week 1** opens on the first configured start day on/after the season start date; start and close day must differ.
9. Hole par is limited to 3–6 and strokes to 1–25; only **Active** players can be entered in a season.
10. Tables are snake_case (`database_migrations` for the spec's `DatabaseMigrations`); backups use `VACUUM INTO`.

## Layout

```
src/core/          pure competition rules (no DB/UI) — all unit-tested
src/shared/        enums, errors, IPC types
src/main/db/       Db interface, adapters, migrations (001 schema, 002 defaults)
src/main/repositories/   players, seasons, points, standings, dashboard, audit, settings
src/main/          Electron main, preload bridge, IPC
src/renderer/      React UI
tests/             node:test suites (+ Node-SQLite adapter)
```
