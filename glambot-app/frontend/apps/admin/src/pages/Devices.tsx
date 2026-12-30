import { useEffect, useState } from 'react';
import { get, post } from '../api';
import { usePoll } from '../ui';

interface Base {
  id: string;
  status: string;
  lastActive: string;
  activeDuration: string;
  isOnline: boolean;
}
interface Devices {
  camera: Base & { resolution: string };
  printer: Base & {
    resolution: string;
    totalPrint: number;
    paperRemaining: number;
    paperTotal: number;
    ribbonRemaining: number;
    paperSize: string;
    paperType: string;
    isReady: boolean;
  };
  robot: Base & { selfTest: SelfTest };
}

/** Robot self-test (connect → enable → initial position → disable) from the dobot service. */
interface SelfTest {
  status: 'idle' | 'testing' | 'passed' | 'failed';
  reason?: string;
  warning?: string;
  startedAt?: string;
  finishedAt?: string;
  sessionActive: boolean;
}

const SELF_TEST_LABEL: Record<SelfTest['status'], [string, string]> = {
  passed: ['Lolos', 'ok'],
  testing: ['Sedang dites', 'warn'],
  failed: ['Gagal', 'err'],
  idle: ['Belum dites', 'warn'],
};

export function Devices() {
  const [fast, setFast] = useState(false);
  const [d, reload, err] = usePoll<Devices>(() => get('/api/admin/devices'), fast ? 2_000 : 10_000, [fast]);
  useEffect(() => setFast(d?.robot.selfTest.status === 'testing'), [d]);
  return (
    <div className="grid">
      <div className="row">
        <h1 style={{ margin: 0 }}>Perangkat</h1>
        <span className="spacer" />
        <button className="btn" onClick={() => void reload()}>
          Tes ulang
        </button>
      </div>
      {err ? <div className="chip err">{err}</div> : null}
      {!d ? <p className="mu">Mengecek perangkat…</p> : null}
      {d ? (
        <div className="grid g3">
          <Card title="Kamera" dev={d.camera} rows={[['Resolusi', d.camera.resolution]]} />
          <Card
            title="Printer"
            dev={d.printer}
            rows={[
              ['Siap cetak', d.printer.isReady ? 'Ya' : 'Tidak'],
              ['Kertas', `${d.printer.paperRemaining} / ${d.printer.paperTotal}`],
              ['Ribbon', d.printer.ribbonRemaining],
              ['Ukuran / jenis', `${d.printer.paperSize || '—'} / ${d.printer.paperType || '—'}`],
              ['Total cetak', d.printer.totalPrint],
            ]}
          />
          <RobotCard robot={d.robot} reload={reload} />
        </div>
      ) : null}
    </div>
  );
}

function RobotCard({ robot, reload }: { robot: Devices['robot']; reload: () => Promise<void> }) {
  const st = robot.selfTest;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const testing = st.status === 'testing';
  const blocked = testing || st.sessionActive;
  const [label, cls] = SELF_TEST_LABEL[st.status] ?? SELF_TEST_LABEL.failed;

  async function reconnect() {
    setBusy(true);
    setMsg(null);
    try {
      await post('/api/admin/robot/selftest');
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
      await reload();
    }
  }

  const rows: [string, React.ReactNode][] = [
    ['Self-test', label],
    ...(st.reason ? ([['Alasan', st.reason]] as [string, React.ReactNode][]) : []),
    ...(st.warning ? ([['Peringatan', st.warning]] as [string, React.ReactNode][]) : []),
    ['Tes terakhir', st.finishedAt ? formatTime(st.finishedAt) : testing ? 'Sedang berjalan…' : '—'],
  ];
  return (
    <Card title="Robot" dev={robot} rows={rows} chip={[label, cls]}>
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn" disabled={blocked || busy} onClick={() => void reconnect()}>
          {testing || busy ? 'Menghubungkan…' : 'Hubungkan ulang robot'}
        </button>
      </div>
      {st.sessionActive && !testing ? <p className="mu small">Tidak bisa saat sesi sedang berjalan.</p> : null}
      {msg ? <div className="chip err" style={{ marginTop: 8 }}>{msg}</div> : null}
    </Card>
  );
}

function formatTime(iso: string) {
  // Python sends e.g. 2026-12-29T11:30:10+0700; Date needs the colon in the offset.
  const t = new Date(iso.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
  return isNaN(t.getTime()) ? iso : t.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
}

function Card({
  title,
  dev,
  rows,
  chip,
  children,
}: {
  title: string;
  dev: Base;
  rows: [string, React.ReactNode][];
  chip?: [string, string];
  children?: React.ReactNode;
}) {
  const [chipLabel, chipCls] = chip ?? (dev.isOnline ? ['Online', 'ok'] : ['Offline', 'err']);
  return (
    <div className="card">
      <div className="row">
        <h2 style={{ margin: 0 }}>{title}</h2>
        <span className="spacer" />
        <span className={`chip ${chipCls}`}>{chipLabel}</span>
      </div>
      <table style={{ marginTop: 10 }}>
        <tbody>
          {(
            [
              ['ID', dev.id || '—'],
              ['Status', dev.status],
              ['Terakhir aktif', dev.lastActive || '—'],
              ['Durasi aktif', dev.activeDuration || '—'],
              ...rows,
            ] as [string, React.ReactNode][]
          ).map(([k, v]) => (
            <tr key={k}>
              <th style={{ width: 130 }}>{k}</th>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {children}
    </div>
  );
}
