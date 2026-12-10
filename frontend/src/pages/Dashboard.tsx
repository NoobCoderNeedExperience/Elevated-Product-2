import { useCallback, useState } from 'react';
import type { Alert, Latest, Settings } from '../lib/api';
import { useApi, usePolling, useTank } from '../lib/context';
import { formatDateTime } from '../lib/format';
import { AlertBanner } from '../components/AlertBanner';
import { MetricCard, OnlineBadge } from '../components/MetricCard';

export const REFRESH_MS = 15_000; // WEB-FR-14

export function DashboardPage() {
  const api = useApi();
  const { tankId, tankName } = useTank();
  const [latest, setLatest] = useState<Latest | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!tankId) return;
    try {
      const [l, a, s] = await Promise.all([api.latest(tankId), api.alerts(tankId, 'active', 20), api.settings(tankId)]);
      setLatest(l);
      setAlerts(a.items);
      setSettings(s);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api, tankId]);

  usePolling(() => void load(), REFRESH_MS, [load]);

  if (!tankId) return null;
  return (
    <div className="page">
      <div className="page-head">
        <h1>{tankName}</h1>
        {latest && <OnlineBadge online={latest.device_online} lastSeen={latest.last_seen_at} />}
      </div>
      {error && (
        <div className="panel error" role="alert">
          Không tải được dữ liệu mới ({error}). Đang thử lại sau 15 giây.
        </div>
      )}
      <AlertBanner alerts={alerts} tankId={tankId} />
      {!latest ? (
        <p className="muted" role="status">Đang tải số đo…</p>
      ) : (
        <>
          <div className="grid-2" aria-live="polite">
            <MetricCard metric="temperature" view={latest.temperature} range={settings?.thresholds.temperature} />
            <MetricCard metric="ph" view={latest.ph} range={settings?.thresholds.ph} />
          </div>
          <p className="muted small">
            {latest.device_online
              ? `Thiết bị ${latest.device_id ?? ''} đang gửi dữ liệu mỗi 15 giây.`
              : latest.last_seen_at
                ? `Thiết bị offline. Lần cuối nhận dữ liệu: ${formatDateTime(latest.last_seen_at)}.`
                : 'Chưa nhận dữ liệu nào từ thiết bị.'}{' '}
            Trang tự cập nhật mỗi 15 giây.
          </p>
        </>
      )}
    </div>
  );
}
