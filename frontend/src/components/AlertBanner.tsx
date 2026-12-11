import { Link } from 'react-router-dom';
import type { Alert } from '../lib/api';
import { METRIC_LABEL, SEVERITY_LABEL, formatValue, type Metric } from '../lib/format';
import { withTank } from './Layout';
import { IconDanger, IconWarn } from './Icons';

/** Shown on the dashboard while any alert is active (WEB-FR-23). */
export function AlertBanner({ alerts, tankId }: { alerts: Alert[]; tankId: string }) {
  const active = alerts.filter((a) => a.status === 'active');
  if (active.length === 0) return null;
  const critical = active.some((a) => a.severity === 'critical');
  return (
    <div className={`banner ${critical ? 'banner-critical' : 'banner-warning'}`} role="alert">
      {critical ? <IconDanger size={20} /> : <IconWarn size={20} />}
      <div className="banner-body">
      <strong>{active.length === 1 ? 'Có 1 cảnh báo đang hoạt động' : `Có ${active.length} cảnh báo đang hoạt động`}</strong>
      <ul>
        {active.map((a) => (
          <li key={a.alert_id}>
            {a.type === 'device_offline'
              ? 'Thiết bị mất kết nối'
              : `${METRIC_LABEL[a.metric]} ${formatValue(a.metric as Metric, a.last_value)} ngoài ngưỡng`}{' '}
            <span className={`sev sev-${a.severity}`}>{SEVERITY_LABEL[a.severity]}</span>
          </li>
        ))}
      </ul>
      <Link to={withTank('/alerts', tankId, { status: 'active' })}>Xem cảnh báo</Link>
      </div>
    </div>
  );
}
