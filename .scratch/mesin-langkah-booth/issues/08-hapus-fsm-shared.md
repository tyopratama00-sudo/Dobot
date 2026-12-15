# 08: Hapus fsm.ts dari shared

Status: done
Blocked by: 04, 05, 07

**What to build:** Hapus `packages/shared/src/fsm.ts` dan `packages/shared/test/fsm.test.ts`, lalu hapus ekspornya dari `index.ts`. Booth tidak lagi mengimpor `CAPTURE_STATES`, `UNPAID_STATES`, `isTerminal`, `SessionState`, `screenForState`, maupun tipe `BoothScreen` dari shared, karena semuanya kini datang dari tabel Langkah. Tipe `SessionSnapshot.status` di `types.ts` memakai tipe Langkah dari booth, atau dipindah ke booth kalau hanya booth yang memakainya. Sembilan state yang tidak pernah ditulis booth ikut hilang.

- [x] Grep `fsm` dan `SESSION_STATES` di `frontend/` tidak menemukan apa pun, di luar `node_modules`.
- [x] Admin tetap ter-typecheck. Kalau admin memakai tipe ini, catat di Comments.
- [x] `scripts/check.sh` lulus.

## Comments

- `SessionSnapshot` dan `SessionCreated` hanya dipakai booth, jadi dipindah ke `apps/booth/src/booth-session/snapshot.ts`; `status` bertipe `BoothStep`. `BoothStep` (19 Langkah) dan `BoothScreen` kini didefinisikan di `steps.ts`, dan `TABLE` menjadi `Record<BoothStep, Row>` sehingga setiap Langkah wajib punya baris.
- Sembilan state yang dibuang: POSE_GUIDANCE, COUNTDOWN, CAPTURING, CAPTURE_SUCCESS, ANGLE_COMPLETE, SESSION_COMPLETE, GENERATING_GALLERY, RESETTING, EXPIRED. Enam yang dulu punya baris hanya untuk restart snapshot lama pindah ke `OLD_NAMES` (fase memotret → ROBOT_MOVING lalu Siap, SESSION_COMPLETE → Review). Kasus `EXPIRED` di `flow.ts` ikut dihapus; booth tidak pernah menulisnya.
- `isTerminal` diganti kolom `ended` (Welcome, Batal, Selesai) dan `isEnded()`. Daftar `UNPAID` lokal di `api/client.ts` diganti `isUnpaid()` dari tabel; Registrasi kini ikut dihitung belum bayar di sana (tanpa sesi Go, `expireGo` tidak berbuat apa-apa).
- Grep `fsm` masih menemukan `fsm_state`: nama field di JSON status robot (`api/client.ts`, dipakai `flow.ts`), bukan FSM sesi. Variabel lokal `fsm` di `flow.ts` diganti `robotState`.
- Admin tidak memakai tipe-tipe ini; typecheck admin lulus tanpa perubahan.
- Belum dikerjakan: field `status` di snapshot masih bernama status, padahal isinya Langkah (ADR 0005). Field itu tersimpan di `pb.glambot`, jadi mengganti namanya butuh migrasi di `fromOldNames`.
