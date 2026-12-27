# BaraHub

Eight card games. Play against bots, or with friends using a room code.

Color Riot, Reactor 21, Overthrow, Meld Market, Summit, Hot Potato, Deep Sea, Blitz.

## Run locally

    npm install
    npm run dev:party   # rooms on :8787
    npm run dev         # site on :3000

Checks: `npm test`, `npm run typecheck`, `npm run build`.

## Deploy

1. Rooms (Cloudflare): `npx wrangler login`, then `npm run deploy:party`.
2. Site (Vercel): import the repo and set `NEXT_PUBLIC_PARTY_HOST` to the Worker host
   (no `https://`), then deploy. Without it, solo play works and rooms are disabled.

## Layout

- `src/engine`: rules and bots, shared by solo play and the server
- `src/components`: UI
- `party/server.ts`: one Durable Object per room, holds the deck and hidden hands
