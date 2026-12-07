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

## Testing & Bug Scanning

```bash
npm test
npm run scan
```

## Scheduled Bug Scan & Morning Approval (GitHub Actions)

1. **Nightly Scan (every 2 days at 23:30 WIB / 16:30 UTC):** [`.github/workflows/bug-scan.yml`](.github/workflows/bug-scan.yml) runs tests, JS syntax checks, DOM ID integrity checks, static security/bug pattern checks, `npm audit`, and a live `/health` probe, uploading the `bug-scan-report` artifact.
2. **Morning Report (next morning at 07:00 WIB / 00:00 UTC):** [`.github/workflows/bug-report.yml`](.github/workflows/bug-report.yml) opens a GitHub Issue labeled `bug-scan` and `pending-approval` summarizing findings from last night's scan.
3. **Approval Execution:** Comment `/approve` on the issue (repository owner/collaborators only) to trigger [`.github/workflows/bug-approve-execute.yml`](.github/workflows/bug-approve-execute.yml), which runs automated dependency fixes + full verification and opens a Pull Request for review (never pushes directly to `main`). Comment `/reject` to dismiss and close the report.

*(Enable **Settings → Actions → General → Workflow permissions → Allow GitHub Actions to create and approve pull requests** in GitHub so the approval workflow can open PRs.)*

## Deploying to Fly.io

This repository includes `fly.toml` and `Dockerfile` configured for `reelcraft-app`:

```bash
flyctl deploy
```

Health checks run against `GET /health` on port `8080`.
