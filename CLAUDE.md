# CLAUDE.md

## Checks

`glambot-app/scripts/check.sh` runs every check (gofmt, go vet, Go tests, typecheck, frontend unit tests); run it before reporting work done. Single Go packages: `glambot-app/backend/scripts/test.sh [pkg] [go test flags]`, which points them at `photobooth_test`. New DB tests use `isolatedDB(t)` (handlers) or `freshDB` (database).

## Agent skills

### Issue tracker

Issues are local markdown files under `.scratch/<feature>/` in this repo. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`), written as a `Status:` line in each issue file. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
