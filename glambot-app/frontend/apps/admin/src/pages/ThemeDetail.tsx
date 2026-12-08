import { useState } from 'react';
import { get, media, post } from '../api';
import { Modal, statusChip, toast, usePoll } from '../ui';
import { loadThemes, type Theme } from './Themes';

interface ThemeFrame {
  id: string;
  name: string;
  category: string;
  thumb_url: string;
  photo_slots: number;
  status: string;
}

type ThemeWithFrames = Theme & { frames: ThemeFrame[] };

export function ThemeDetail({ id }: { id: string }) {
  const [theme, reload, err] = usePoll<ThemeWithFrames>(() => get(`/api/admin/themes/${encodeURIComponent(id)}`), 0, [id]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [moving, setMoving] = useState(false);

  const frames = theme?.frames ?? [];
  // Pilihan yang masih ada di Tema ini (frame bisa sudah pindah setelah reload).
  const selected = frames.filter((f) => picked.has(f.id));
  const allPicked = frames.length > 0 && selected.length === frames.length;

  const toggle = (fid: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(fid)) n.delete(fid);
      else n.add(fid);
      return n;
    });
  const toggleAll = () => setPicked(allPicked ? new Set() : new Set(frames.map((f) => f.id)));

  return (
    <div className="grid">
      <div className="row">
        <a className="btn" href="#/tema">
          ← Semua Tema
        </a>
      </div>
      {err ? <div className="chip err">{err}</div> : null}
      {theme ? (
        <>
          <div className="row" style={{ gap: 12, alignItems: 'center' }}>
            <h1 style={{ margin: 0 }}>{theme.name}</h1>
            {theme.is_active ? <span className="chip ok">Aktif</span> : <span className="chip mu">Nonaktif</span>}
            <span className="mu">
              {theme.active_frame_count} / {theme.frame_count} frame aktif
            </span>
          </div>
          {!theme.is_active && theme.active_frame_count > 0 ? (
            <p className="mu small" style={{ margin: 0 }}>
              Tema ini nonaktif, jadi frame aktif di dalamnya tidak tampil di booth.
            </p>
          ) : null}
          <div className="card">
            <div className="row" style={{ alignItems: 'center', gap: 12 }}>
              <span className="mu">{selected.length > 0 ? `${selected.length} frame dipilih` : 'Pilih frame untuk dipindahkan'}</span>
              <span className="spacer" />
              <button className="btn pr" disabled={selected.length === 0} onClick={() => setMoving(true)}>
                Pindahkan ke Tema…
              </button>
            </div>
            <div className="tbl">
              <table>
                <thead>
                  <tr>
                    <th>
                      <input type="checkbox" checked={allPicked} disabled={frames.length === 0} onChange={toggleAll} aria-label="Pilih semua frame" />
                    </th>
                    <th />
                    <th>Nama</th>
                    <th>Kategori</th>
                    <th>Slot</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {frames.map((fr) => (
                    <tr key={fr.id} onClick={() => toggle(fr.id)} style={{ cursor: 'pointer' }}>
                      <td>
                        <input
                          type="checkbox"
                          checked={picked.has(fr.id)}
                          onChange={() => toggle(fr.id)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`Pilih ${fr.name}`}
                        />
                      </td>
                      <td>{fr.thumb_url ? <img className="thumb" src={media(fr.thumb_url)} alt="" loading="lazy" /> : null}</td>
                      <td>
                        <b>{fr.name}</b>
                        <div className="small mu">{fr.id}</div>
                      </td>
                      <td>{fr.category}</td>
                      <td>{fr.photo_slots}</td>
                      <td>{statusChip(fr.status)}</td>
                    </tr>
                  ))}
                  {frames.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="mu">
                        Tema ini belum berisi frame.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}
      {moving && theme ? (
        <MoveFrames
          from={theme}
          frames={selected}
          onClose={() => setMoving(false)}
          onMoved={async () => {
            setPicked(new Set());
            await reload();
          }}
        />
      ) : null}
    </div>
  );
}

function MoveFrames({ from, frames, onClose, onMoved }: { from: Theme; frames: ThemeFrame[]; onClose: () => void; onMoved: () => Promise<unknown> }) {
  const [themes] = usePoll<Theme[]>(loadThemes);
  const [target, setTarget] = useState('');
  const [saving, setSaving] = useState(false);
  const others = (themes ?? []).filter((t) => t.id !== from.id);
  const dest = others.find((t) => String(t.id) === target);
  const activeMoving = frames.filter((f) => f.status === 'active').length;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dest) return;
    setSaving(true);
    try {
      await post(`/api/admin/themes/${dest.id}/frames`, { frameIds: frames.map((f) => f.id) });
      toast(`${frames.length} frame dipindahkan ke "${dest.name}"`);
      await onMoved();
      onClose();
    } catch (ex) {
      toast((ex as Error).message, true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`Pindahkan ${frames.length} frame`} onClose={onClose}>
      <form className="grid" onSubmit={save}>
        <label className="f">
          Tema tujuan
          <select value={target} onChange={(e) => setTarget(e.target.value)} required autoFocus>
            <option value="">Pilih Tema…</option>
            {others.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.is_active ? '' : ' (nonaktif)'}
              </option>
            ))}
          </select>
        </label>
        {themes && others.length === 0 ? <p className="small mu">Belum ada Tema lain. Buat Tema baru dulu di halaman Tema.</p> : null}
        {dest && !dest.is_active && activeMoving > 0 ? (
          <p className="small mu" style={{ margin: 0 }}>
            Tema "{dest.name}" nonaktif. {activeMoving} frame aktif yang dipindah tidak akan tampil di booth sampai Tema itu dinyalakan. Status aktif frame-nya tidak berubah.
          </p>
        ) : null}
        <div className="btns">
          <button className="btn pr" disabled={!dest || saving}>
            {saving ? 'Memindahkan…' : 'Pindahkan'}
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Batal
          </button>
        </div>
      </form>
    </Modal>
  );
}
