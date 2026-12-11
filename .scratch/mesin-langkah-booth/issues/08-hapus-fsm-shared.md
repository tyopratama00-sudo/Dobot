# 08: Hapus fsm.ts dari shared

Status: ready-for-agent
Blocked by: 04, 05, 07

**What to build:** Hapus `packages/shared/src/fsm.ts` dan `packages/shared/test/fsm.test.ts`, lalu hapus ekspornya dari `index.ts`. Booth tidak lagi mengimpor `CAPTURE_STATES`, `UNPAID_STATES`, `isTerminal`, `SessionState`, `screenForState`, maupun tipe `BoothScreen` dari shared, karena semuanya kini datang dari tabel Langkah. Tipe `SessionSnapshot.status` di `types.ts` memakai tipe Langkah dari booth, atau dipindah ke booth kalau hanya booth yang memakainya. Sembilan state yang tidak pernah ditulis booth ikut hilang.

- [ ] Grep `fsm` dan `SESSION_STATES` di `frontend/` tidak menemukan apa pun, di luar `node_modules`.
- [ ] Admin tetap ter-typecheck. Kalau admin memakai tipe ini, catat di Comments.
- [ ] `scripts/check.sh` lulus.
