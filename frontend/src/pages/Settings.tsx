import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, type Calibration, type Member, type Role, type Settings } from '../lib/api';
import { useApi, useTank } from '../lib/context';
import { ROLE_LABEL, formatDateTime } from '../lib/format';

const LIMITS = { temperature: { min: 0, max: 50, step: 0.1 }, ph: { min: 0, max: 14, step: 0.01 } } as const;
const BUFFERS = [4.01, 6.86, 9.18];

/** Client-side check matching the backend (WEB-FR-16); the backend checks again. */
export function rangeError(metric: 'temperature' | 'ph', min: number, max: number): string | null {
  const lim = LIMITS[metric];
  if (!Number.isFinite(min) || !Number.isFinite(max)) return 'Nhập số';
  if (min < lim.min || max > lim.max) return `Phải nằm trong ${lim.min}–${lim.max}`;
  if (min >= max) return 'Giá trị nhỏ nhất phải nhỏ hơn giá trị lớn nhất';
  return null;
}

export function SettingsPage() {
  const { tankId, role } = useTank();
  const isAdmin = role === 'admin';
  if (!tankId) return null;
  return (
    <div className="page">
      <div className="page-head">
        <h1>Cài đặt</h1>
      </div>
      {!isAdmin && (
        <p className="panel" role="note">
          Bạn đang xem với vai trò {role ? ROLE_LABEL[role] : ''}. Chỉ quản trị viên của bể mới được thay đổi cài đặt.
        </p>
      )}
      <ThresholdForm tankId={tankId} isAdmin={isAdmin} />
      <CalibrationSection tankId={tankId} isAdmin={isAdmin} />
      {isAdmin && <MembersSection tankId={tankId} />}
    </div>
  );
}

function ThresholdForm({ tankId, isAdmin }: { tankId: string; isAdmin: boolean }) {
  const api = useApi();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [form, setForm] = useState({ tmin: '', tmax: '', pmin: '', pmax: '', emails: '' });
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.settings(tankId).then((s) => {
      setSettings(s);
      setForm({
        tmin: String(s.thresholds.temperature.min),
        tmax: String(s.thresholds.temperature.max),
        pmin: String(s.thresholds.ph.min),
        pmax: String(s.thresholds.ph.max),
        emails: s.alert_emails.join('\n'),
      });
    }, (e) => setMsg({ kind: 'err', text: (e as Error).message }));
  }, [api, tankId]);

  const num = (s: string) => (s.trim() === '' ? NaN : Number(s.replace(',', '.')));
  const tErr = rangeError('temperature', num(form.tmin), num(form.tmax));
  const pErr = rangeError('ph', num(form.pmin), num(form.pmax));

  async function save(e: FormEvent) {
    e.preventDefault();
    if (tErr || pErr) return;
    setBusy(true);
    setMsg(null);
    try {
      const s = await api.saveSettings(tankId, {
        thresholds: {
          temperature: { min: num(form.tmin), max: num(form.tmax) },
          ph: { min: num(form.pmin), max: num(form.pmax) },
        },
        alert_emails: form.emails.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean),
      });
      setSettings(s);
      setMsg({ kind: 'ok', text: 'Đã lưu cài đặt' });
    } catch (err) {
      const d = err instanceof ApiError && err.details ? ` (${Object.values(err.details).join('; ')})` : '';
      setMsg({ kind: 'err', text: `${(err as Error).message}${d}` });
    } finally {
      setBusy(false);
    }
  }

  const field = (key: keyof typeof form, label: string, metric: 'temperature' | 'ph') => (
    <label>
      {label}
      <input
        type="number"
        inputMode="decimal"
        step={LIMITS[metric].step}
        min={LIMITS[metric].min}
        max={LIMITS[metric].max}
        value={form[key]}
        disabled={!isAdmin}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      />
    </label>
  );

  return (
    <section className="card" aria-labelledby="thr-h">
      <h2 id="thr-h">Ngưỡng cảnh báo</h2>
      {settings?.is_default && <p className="muted small">Đang dùng ngưỡng mặc định 24–28 °C và pH 6,5–7,5.</p>}
      {settings?.updated_at && <p className="muted small">Cập nhật lần cuối {formatDateTime(settings.updated_at)}</p>}
      <form onSubmit={save} className="form" noValidate>
        <fieldset>
          <legend>Nhiệt độ (°C)</legend>
          <div className="row-wrap">
            {field('tmin', 'Thấp nhất', 'temperature')}
            {field('tmax', 'Cao nhất', 'temperature')}
          </div>
          {tErr && isAdmin && <p className="form-error">{tErr}</p>}
        </fieldset>
        <fieldset>
          <legend>pH</legend>
          <div className="row-wrap">
            {field('pmin', 'Thấp nhất', 'ph')}
            {field('pmax', 'Cao nhất', 'ph')}
          </div>
          {pErr && isAdmin && <p className="form-error">{pErr}</p>}
        </fieldset>
        <label>
          E-mail nhận cảnh báo (mỗi dòng một địa chỉ; để trống thì gửi cho quản trị viên)
          <textarea rows={3} value={form.emails} disabled={!isAdmin} onChange={(e) => setForm({ ...form, emails: e.target.value })} />
        </label>
        {isAdmin && (
          <button type="submit" className="btn btn-primary" disabled={busy || !!tErr || !!pErr}>
            {busy ? 'Đang lưu…' : 'Lưu cài đặt'}
          </button>
        )}
        {msg && (
          <p className={msg.kind === 'ok' ? 'notice' : 'form-error'} role={msg.kind === 'ok' ? 'status' : 'alert'}>
            {msg.text}
          </p>
        )}
      </form>
    </section>
  );
}

function CalibrationSection({ tankId, isAdmin }: { tankId: string; isAdmin: boolean }) {
  const api = useApi();
  const [items, setItems] = useState<Calibration[]>([]);
  const [buffer, setBuffer] = useState('6.86');
  const [measured, setMeasured] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    api.calibrations(tankId).then((r) => setItems(r.items), () => undefined);
  }, [api, tankId]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const m = Number(measured.replace(',', '.'));
    if (!Number.isFinite(m) || m < 0 || m > 14) {
      setMsg({ kind: 'err', text: 'pH đo được phải trong 0–14' });
      return;
    }
    try {
      const rec = await api.addCalibration(tankId, { buffer_ph: Number(buffer), measured_ph: m, note: note.trim() || undefined });
      setItems([rec, ...items]);
      setMeasured('');
      setNote('');
      setMsg(
        rec.result === 'within_tolerance'
          ? { kind: 'ok', text: `Đạt: lệch ${rec.deviation.toFixed(2)} pH (cho phép ±0,1)` }
          : { kind: 'err', text: `Lệch ${rec.deviation.toFixed(2)} pH, vượt ±0,1. Số đo pH sẽ bị đánh dấu chưa hiệu chuẩn cho tới khi hiệu chuẩn lại.` },
      );
    } catch (err) {
      setMsg({ kind: 'err', text: (err as Error).message });
    }
  }

  return (
    <section className="card" aria-labelledby="cal-h">
      <h2 id="cal-h">Hiệu chuẩn pH</h2>
      <p className="muted small">
        Nhúng đầu dò vào dung dịch chuẩn, đợi số trên LCD ổn định rồi ghi lại. Nếu lệch quá 0,1 pH, số đo pH sau đó bị đánh dấu chưa hiệu chuẩn.
      </p>
      {isAdmin && (
        <form onSubmit={submit} className="form" noValidate>
          <div className="row-wrap">
            <label>
              Dung dịch chuẩn
              <select value={buffer} onChange={(e) => setBuffer(e.target.value)}>
                {BUFFERS.map((b) => (
                  <option key={b} value={String(b)}>
                    pH {b.toFixed(2)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              pH thiết bị hiển thị
              <input type="number" inputMode="decimal" step="0.01" min={0} max={14} value={measured} onChange={(e) => setMeasured(e.target.value)} required />
            </label>
            <label className="grow">
              Ghi chú
              <input type="text" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
          </div>
          <button className="btn btn-primary" type="submit" disabled={!measured}>
            Ghi lần hiệu chuẩn
          </button>
          {msg && (
            <p className={msg.kind === 'ok' ? 'notice' : 'form-error'} role={msg.kind === 'ok' ? 'status' : 'alert'}>
              {msg.text}
            </p>
          )}
        </form>
      )}
      {items.length === 0 ? (
        <p className="muted">Chưa có lần hiệu chuẩn nào.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Thời điểm</th>
                <th scope="col">Dung dịch</th>
                <th scope="col">Đo được</th>
                <th scope="col">Lệch</th>
                <th scope="col">Kết quả</th>
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.calibration_id}>
                  <td>{formatDateTime(c.recorded_at)}</td>
                  <td>{c.buffer_ph.toFixed(2)}</td>
                  <td>{c.measured_ph.toFixed(2)}</td>
                  <td>{c.deviation > 0 ? '+' : ''}{c.deviation.toFixed(2)}</td>
                  <td>{c.result === 'within_tolerance' ? <span className="tag tag-ok">Đạt</span> : <span className="tag tag-invalid">Không đạt</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function MembersSection({ tankId }: { tankId: string }) {
  const api = useApi();
  const [items, setItems] = useState<Member[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('viewer');
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    api.members(tankId).then((r) => setItems(r.items), (e) => setMsg((e as Error).message));
  }, [api, tankId]);

  async function add(e: FormEvent) {
    e.preventDefault();
    try {
      setItems((await api.putMember(tankId, email.trim(), role)).items);
      setEmail('');
      setMsg('Đã cập nhật thành viên');
    } catch (err) {
      setMsg((err as Error).message);
    }
  }

  return (
    <section className="card" aria-labelledby="mem-h">
      <h2 id="mem-h">Thành viên</h2>
      <ul className="member-list">
        {items.map((m) => (
          <li key={m.uid}>
            <span>{m.email ?? m.uid}</span> <span className="role-tag">{ROLE_LABEL[m.role]}</span>{' '}
            <button
              type="button"
              className="btn btn-ghost small"
              onClick={async () => {
                try {
                  setItems((await api.removeMember(tankId, m.uid)).items);
                } catch (err) {
                  setMsg((err as Error).message);
                }
              }}
              aria-label={`Xóa ${m.email ?? m.uid} khỏi bể`}
            >
              Xóa
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="form" noValidate>
        <div className="row-wrap">
          <label className="grow">
            E-mail (người này cần đăng nhập website một lần trước)
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label>
            Vai trò
            <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
              <option value="viewer">Người xem</option>
              <option value="analyst">Phân tích</option>
              <option value="admin">Quản trị</option>
            </select>
          </label>
        </div>
        <button className="btn" type="submit" disabled={!email}>
          Thêm hoặc đổi vai trò
        </button>
        {msg && <p className="muted" role="status">{msg}</p>}
      </form>
    </section>
  );
}
