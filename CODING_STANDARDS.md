# Coding Standards

Rules a reviewer applies by judgement. Anything a machine can check lives in `glambot-app/scripts/check.sh` instead.

## Naming

- **One concept, one identifier stem.** Code identifiers use the English name that matches the table and route (`theme`, `frame`, `session`); user-facing text and comments use the `GLOSSARY.md` term (Tema, Kategori, Registrasi). A concept must not appear as both `Tema…` and `Theme…` across Go and TypeScript. `Test…` function names are sentences describing behaviour and use glossary terms (`TestDeleteTemaWithFramesIsRejectedWithCount`).

## Comments

- **Cite durable sources.** A comment that points to a rule names `GLOSSARY.md` or an ADR in `docs/adr/`, never `.scratch/`, which holds disposable working files. If the rule isn't written down anywhere durable yet, add it to the glossary or an ADR first.
- **Cite only what the source says.** If a comment says "per GLOSSARY.md", the glossary must contain that rule.

## Tests

- **Tests stay valid on any date.** When a handler checks the real clock (expiry, "sesi sudah berakhir"), the test derives those times from `time.Now()`; a fixed date such as `t0` is only for code paths that take the time as a parameter.
- **New test helpers get feature-specific names.** All `handlers` tests share one package, so a generic helper name (`temaID`, `setup`) collides with another feature's helper.
