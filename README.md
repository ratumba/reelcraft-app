# ReelCraft Cloud Studio (`reelcraft-app`)

Browser-based short-form video and reel production studio deployed on Fly.io.

- **Live Fly.io Domain:** https://reelcraft-app.fly.dev
- **Fly.io App Name:** `reelcraft-app` (primary region: `iad`)

## Local Development

```bash
npm install
npm run dev
```

The app starts on `http://localhost:8080` by default (configurable via `PORT` and `DATA_DIR`).

## Testing

```bash
npm test
```

## Deploying to Fly.io

This repository includes `fly.toml` and `Dockerfile` configured for `reelcraft-app`:

```bash
flyctl deploy
```

Health checks run against `GET /health` on port `8080`.
