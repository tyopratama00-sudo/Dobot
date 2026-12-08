# CLAUDE.md

## Backend tests

Run Go tests with `glambot-app/backend/scripts/test.sh [pkg] [go test flags]`: it points them at `photobooth_test`. New DB tests use `isolatedDB(t)` (handlers) or `freshDB` (database).

## Agent skills

### Issue tracker

Issues are local markdown files under `.scratch/<feature>/` in this repo. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`), written as a `Status:` line in each issue file. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
