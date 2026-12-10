import type { MetricView, Range } from '../lib/api';
import { ERROR_TEXT, METRIC_LABEL, formatAge, formatDateTime, formatValue, type Metric } from '../lib/format';

export const LABEL_STALE = 'Dữ liệu cũ';
export const LABEL_INVALID = 'Không có dữ liệu hợp lệ';

/** One live value with its age and state labels (WEB-FR-12, 13). */
export function MetricCard({ metric, view, range }: { metric: Metric; view: MetricView; range?: Range }) {
  const title = METRIC_LABEL[metric];
  const outside = view.state === 'ok' && range && view.value !== null && (view.value < range.min || view.value > range.max);
  let body;
  if (view.state === 'ok') {
    body = (
      <>
        <p className={`big-value ${outside ? 'value-alert' : ''}`}>{formatValue(metric, view.value)}</p>
        <p className="muted">
          Cập nhật {formatAge(view.age_s)}
          {view.time_unverified && <span title="Thiết bị chưa đồng bộ giờ"> · giờ ước lượng</span>}
        </p>
      </>
    );
  } else if (view.state === 'stale') {
    body = (
      <>
        <p className="big-value value-stale">{formatValue(metric, view.last_valid?.value ?? null)}</p>
        <p>
          <span className="tag tag-stale">{LABEL_STALE}</span>
        </p>
        <p className="muted">Đo lúc {formatDateTime(view.last_valid?.measured_at ?? view.last_valid?.received_at)}</p>
      </>
    );
  } else {
    body = (
      <>
        <p className="big-value value-invalid">—</p>
        <p>
          <span className="tag tag-invalid">{LABEL_INVALID}</span>
        </p>
        {view.error_code && <p className="muted">{ERROR_TEXT[view.error_code] ?? view.error_code}</p>}
        {view.last_valid && (
          <p className="muted">
            Giá trị hợp lệ gần nhất: {formatValue(metric, view.last_valid.value)} ({formatAge(view.last_valid.age_s)})
          </p>
        )}
      </>
    );
  }
  return (
    <section className="card metric-card" aria-labelledby={`m-${metric}`}>
      <div className="card-head">
        <h2 id={`m-${metric}`}>{title}</h2>
        {metric === 'ph' && view.state !== 'no_data' && view.calibrated === false && (
          <span className="tag tag-warn" title="Lần kiểm tra hiệu chuẩn gần nhất lệch quá 0,1 pH hoặc thiết bị đang dùng hệ số mặc định">
            Chưa hiệu chuẩn
          </span>
        )}
      </div>
      {body}
      {range && (
        <p className="muted small">
          Ngưỡng an toàn: {formatValue(metric, range.min)} – {formatValue(metric, range.max)}
        </p>
      )}
    </section>
  );
}

export function OnlineBadge({ online, lastSeen }: { online: boolean; lastSeen: string | null }) {
  return (
    <span className={`badge ${online ? 'badge-online' : 'badge-offline'}`} title={lastSeen ? `Lần cuối nhận dữ liệu: ${formatDateTime(lastSeen)}` : 'Chưa nhận dữ liệu'}>
      <span className="dot" aria-hidden="true" />
      {online ? 'Online' : 'Offline'}
    </span>
  );
}
