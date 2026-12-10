import { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Alert } from '../lib/api';
import { useApi, usePolling, useTank } from '../lib/context';
import { METRIC_LABEL, SEVERITY_LABEL, formatDateTime, formatValue, type Metric } from '../lib/format';

type Filter = 'active' | 'resolved' | 'all';
const FILTERS: Array<{ key: Filter; label: string }> = [
  { key: 'active', label: 'Đang hoạt động' },
  { key: 'resolved', label: 'Đã đóng' },
  { key: 'all', label: 'Tất cả' },
];

function describe(a: Alert): string {
  if (a.type === 'device_offline') return 'Không nhận được dữ liệu trong 45 giây';
  const m = a.metric as Metric;
  const range = a.range ? `ngưỡng ${formatValue(m, a.range.min)} – ${formatValue(m, a.range.max)}` : '';
  return `Mở ở ${formatValue(m, a.open_value)}, xa nhất ${formatValue(m, a.peak_value)}, gần nhất ${formatValue(m, a.last_value)} (${range})`;
}

/** Active and resolved alerts with metric, severity and time (WEB-FR-24). */
export function AlertsPage() {
  const api = useApi();
  const { tankId } = useTank();
  const [params, setParams] = useSearchParams();
  const filter: Filter = (['active', 'resolved', 'all'] as const).find((f) => f === params.get('status')) ?? 'all';
  const [items, setItems] = useState<Alert[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!tankId) return;
    try {
      const r = await api.alerts(tankId, filter, 200);
      setItems(r.items);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api, tankId, filter]);
  usePolling(() => void load(), 15_000, [load]);

  return (
    <div className="page">
      <div className="page-head">
        <h1>Cảnh báo</h1>
        <div className="filters" role="group" aria-label="Lọc cảnh báo">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              className={`btn ${filter === f.key ? 'btn-primary' : ''}`}
              aria-pressed={filter === f.key}
              onClick={() => {
                const next = new URLSearchParams(params);
                next.set('status', f.key);
                setParams(next);
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>
      {error && <div className="panel error" role="alert">Không tải được cảnh báo: {error}</div>}
      {!items ? (
        <p className="muted" role="status">Đang tải…</p>
      ) : items.length === 0 ? (
        <p className="panel">{filter === 'active' ? 'Không có cảnh báo nào đang hoạt động.' : 'Chưa có cảnh báo nào.'}</p>
      ) : (
        <div className="table-wrap card">
          <table className="alerts-table">
            <thead>
              <tr>
                <th scope="col">Chỉ số</th>
                <th scope="col">Mức độ</th>
                <th scope="col">Trạng thái</th>
                <th scope="col">Bắt đầu</th>
                <th scope="col">Kết thúc</th>
                <th scope="col">Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.alert_id} className={a.status === 'active' ? 'row-active' : undefined}>
                  <td data-label="Chỉ số">{METRIC_LABEL[a.metric]}</td>
                  <td data-label="Mức độ">
                    <span className={`sev sev-${a.severity}`}>{SEVERITY_LABEL[a.severity]}</span>
                  </td>
                  <td data-label="Trạng thái">{a.status === 'active' ? 'Đang hoạt động' : 'Đã đóng'}</td>
                  <td data-label="Bắt đầu">{formatDateTime(a.opened_at)}</td>
                  <td data-label="Kết thúc">{a.resolved_at ? formatDateTime(a.resolved_at) : '—'}</td>
                  <td data-label="Chi tiết" className="small">{describe(a)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
