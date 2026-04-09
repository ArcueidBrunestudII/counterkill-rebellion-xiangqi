# Counterkill Rebellion Xiangqi

[English](./README.en.md) | [简体中文](./README.zh-CN.md)

Counterkill Rebellion Xiangqi is an online two-player xiangqi variant with a shared lobby, fixed tables, random side assignment, and server-authoritative match resolution.

## Live Links

- Demo: [https://xiangqi.dimstar.me/](https://xiangqi.dimstar.me/)
- Contact: [https://dimstar.me/](https://dimstar.me/)
- Source: [ArcueidBrunestudII/counterkill-rebellion-xiangqi](https://github.com/ArcueidBrunestudII/counterkill-rebellion-xiangqi)

## Features

- Fixed public lobby with 8 tables
- Seat-based room flow for two players
- Random assignment of red and black after both players are ready
- Black-side board orientation flips so each player sees their own camp at the bottom
- Server-authoritative rules for counterkill, rebellion, and post-game reset
- Automatic return to the lobby after the match ends

## Stack

- Plain HTML, CSS, and browser-side JavaScript modules
- Node.js HTTP server without third-party runtime dependencies
- Server-Sent Events for real-time lobby and game state updates

## Local Development

Run with PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File .\start-local.ps1
```

Or directly with Node.js:

```powershell
node .\server.mjs 8123
```

Optional environment variables:

- `PORT`: server port
- `HOST`: bind address, default `0.0.0.0`
- `TABLE_COUNT`: fixed number of lobby tables, default `8`

## Tests

```powershell
node --test
```

## Licensing

### Code

Unless otherwise noted, original source code in this repository is licensed under `AGPL-3.0-or-later`.

### Bundled visual assets

The xiangqi board and piece artwork in [`assets/xiangqi-gmchess/`](./assets/xiangqi-gmchess/) come from `Kadagaden/chess-pieces`, specifically the `gmchess style wood xiangqi set`, and are distributed under `CC BY 4.0`.

- Upstream project: [Kadagaden/chess-pieces](https://github.com/Kadagaden/chess-pieces)
- Included license file: [`assets/xiangqi-gmchess/LICENSE-CC-BY-4.0.txt`](./assets/xiangqi-gmchess/LICENSE-CC-BY-4.0.txt)

These visual assets are not relicensed under AGPL in this repository.

## Notice

This project is an independent xiangqi variant implementation. It is not affiliated with or endorsed by the original visual asset authors.
