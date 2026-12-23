# MEMORY LEAK

> Everyone remembers something. Nobody remembers the truth.

A full-stack 3D multiplayer psychological mystery and social deduction game built with React, TypeScript, Vite, Tailwind CSS, Three.js, Zustand, Express, and Socket.IO.

## Commands

```bash
npm install
npm run dev                  # Starts Express + Socket.IO + Vite on port 3000
npm run validate:scenarios   # Validates all scenario JSON definitions
npm test                     # Runs Vitest unit tests
npm run lint                 # TypeScript typecheck
npm run build                # Builds client (dist/) and server (dist-server/)
npm start                    # Runs production server on port 3000
```

## Scenarios Included

1. **Memory Zero** — The original archive disaster (`memory-zero`)
2. **The Missing Hour** — Sixty minutes erased from every clock (`the-missing-hour`)
3. **Room 404** — Someone appears in records nobody remembers (`room-404`)

## Testing Multiplayer Locally

Open 4 to 10 browser tabs at `http://localhost:3000`. Sessions are stored per tab (via `sessionStorage` Bearer token alongside HttpOnly cookies), allowing multiple distinct accounts to join the same room code simultaneously for testing.

## Environment Variables & External Services

See `.env.example` for all supported variables:

- `DATABASE_URL` — Optional PostgreSQL/Prisma database connection. In ephemeral/local environments without `DATABASE_URL`, accounts, sessions, rooms, and match statistics run in memory.
- `RESEND_API_KEY` — Optional email delivery provider for verification/reset links. When unset, accounts are auto-verified on registration so players can enter immediately.
- `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` — Optional LiveKit WebRTC credentials. When unset, the voice panel clearly reports missing credentials rather than simulating audio.

## Architecture

- `src/shared/types.ts` — Zod schemas, event contracts, and view types (no `truth` or `authenticity` fields exposed to clients before `results`).
- `src/shared/scenarios.ts` — 3 complete scenarios and `validateAllScenarios()` rule checker.
- `src/shared/engine.ts` — Pure server-authoritative game engine (`applyAction`, `viewFor`, `triggerDistortion`, `scoreMatch`).
- `server.ts` — Express + Socket.IO server with `bcryptjs` password hashing, hashed sessions, rate limiting, request-ID deduplication, authoritative phase timers, and reconnect handling.
- `src/components/ArchiveScene.tsx` — Procedural Three.js Archive environment (Memory Core, instanced monoliths, Lobby avatars, clickable holographic evidence shards, Distortion emergency lighting, Reconstruction table).
- `src/lib/audio.ts` — Procedural Web Audio API sound manager with Master, Music, Effects, and Voice sliders.
