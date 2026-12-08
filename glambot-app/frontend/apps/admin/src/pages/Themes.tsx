import { useState } from 'react';
import { del, get, patch, post } from '../api';
import { Modal, toast, useAction, usePoll } from '../ui';

/** Tema seperti yang dibawa tiap frame. is_active = status Temanya, bukan status frame. */
export interface ThemeRef {
  id: number;
  name: string;
  is_active: boolean;
}

/** Label Tema di pilihan dropdown; Tema nonaktif ditandai. */
export const themeOptionLabel = (t: ThemeRef) => (t.is_active ? t.name : `${t.name} (nonaktif)`);

export interface Theme extends ThemeRef {
  /** Semua frame di Tema. */
  frame_count: number;
  /** Frame yang status aktifnya sendiri menyala, terlepas dari status Tema. */
  active_frame_count: number;
}

export const loadThemes = () => get<{ data: Theme[] }>('/api/admin/themes').then((r) => r.data);

export function Themes() {
  const [list, reload, err] = usePoll<Theme[]>(loadThemes);
  const [name, setName] = useState('');
  const [rename, setRename] = useState<Theme | null>(null);
  const { busy, run } = useAction();

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await run('create', () => post('/api/admin/themes', { name: name.trim() }), `Tema "${name.trim()}" dibuat (nonaktif)`);
    if (r) setName('');
    await reload();
  };
  const toggle = async (t: Theme) => {
    await run('toggle', () => patch(`/api/admin/themes/${t.id}`, { isActive: !t.is_active }), t.is_active ? `Tema "${t.name}" dimatikan` : `Tema "${t.name}" dinyalakan`);
    await reload();
  };
  const remove = async (t: Theme) => {
    if (!confirm(`Hapus Tema "${t.name}"?`)) return;
    await run('del', () => del(`/api/admin/themes/${t.id}`), 'Tema dihapus');
    await reload();
  };

  return (
    <div className="grid">
      <h1>Tema</h1>
      <p className="mu small" style={{ margin: 0 }}>
        Frame tampil di booth hanya kalau frame itu aktif dan Temanya aktif. Mematikan Tema tidak mengubah status aktif frame di dalamnya.
      </p>
      <div className="card">
        <form className="form" style={{ alignItems: 'end' }} onSubmit={create}>
          <label className="f">
            Nama Tema baru
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="mis. Valentine" maxLength={100} />
          </label>
          <button className="btn pr" disabled={!name.trim() || busy !== null}>
            + Buat Tema
          </button>
        </form>
        <p className="small mu" style={{ marginBottom: 0 }}>
          Tema baru selalu nonaktif, jadi frame-nya bisa disiapkan dulu sebelum tampil di booth.
        </p>
      </div>
      <div className="card">
        {err ? <div className="chip err">{err}</div> : null}
        <div className="tbl">
          <table>
            <thead>
              <tr>
                <th>Nama</th>
                <th>Frame aktif / total</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {(list ?? []).map((t) => (
                <tr key={t.id}>
                  <td>
                    <a href={`#/tema/${t.id}`}>
                      <b>{t.name}</b>
                    </a>
                  </td>
                  <td>
                    {t.active_frame_count} / {t.frame_count}
                  </td>
                  <td>
                    <label className="chk">
                      <input type="checkbox" role="switch" checked={t.is_active} disabled={busy !== null} onChange={() => void toggle(t)} aria-label={`Tema ${t.name} aktif`} />
                      {t.is_active ? <span className="chip ok">Aktif</span> : <span className="chip mu">Nonaktif</span>}
                    </label>
                  </td>
                  <td>
                    <div className="btns">
                      <a className="btn" href={`#/tema/${t.id}`}>
                        Lihat frame
                      </a>
                      <button className="btn" onClick={() => setRename(t)}>
                        Ganti nama
                      </button>
                      <button
                        className="btn er"
                        disabled={busy !== null}
                        title={t.frame_count > 0 ? `Masih berisi ${t.frame_count} frame` : undefined}
                        onClick={() => void remove(t)}
                      >
                        Hapus
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {list && list.length === 0 ? (
                <tr>
                  <td colSpan={4} className="mu">
                    Belum ada Tema.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
      {rename ? <RenameTheme theme={rename} onClose={() => setRename(null)} onSaved={reload} /> : null}
    </div>
  );
}

function RenameTheme({ theme, onClose, onSaved }: { theme: Theme; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const [name, setName] = useState(theme.name);
  const [saving, setSaving] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await patch(`/api/admin/themes/${theme.id}`, { name: name.trim() });
      toast('Nama Tema disimpan');
      await onSaved();
      onClose();
    } catch (ex) {
      toast((ex as Error).message, true);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal title={`Ganti nama ${theme.name}`} onClose={onClose}>
      <form className="grid" onSubmit={save}>
        <label className="f">
          Nama Tema
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoFocus required />
        </label>
        <div className="btns">
          <button className="btn pr" disabled={!name.trim() || saving}>
            {saving ? 'Menyimpan…' : 'Simpan'}
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Batal
          </button>
        </div>
      </form>
    </Modal>
  );
}
