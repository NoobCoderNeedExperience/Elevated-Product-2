import type { ReactNode } from 'react';
import type { MetricView, Range } from '../lib/api';
import { ERROR_TEXT, METRIC_LABEL, formatAge, formatDateTime, formatValue, unitOf, type Metric } from '../lib/format';
import { IconClock, IconDanger, IconGauge, IconOk, IconSlash, IconWarn } from './Icons';

export const LABEL_STALE = 'Dữ liệu cũ';
export const LABEL_INVALID = 'Không có dữ liệu hợp lệ';

/** Share of the safe range's width that counts as "close to a limit" (display only, no alert is raised). */
export const WARN_BAND = 0.1;

export type Level = 'ok' | 'near' | 'outside';

export function levelOf(value: number, range: Range): Level {
  if (value < range.min || value > range.max) return 'outside';
  const band = (range.max - range.min) * WARN_BAND;
  if (value < range.min + band || value > range.max - band) return 'near';
  return 'ok';
}

/** Big number with the unit set smaller beside it. */
function BigValue({ metric, value, className }: { metric: Metric; value: number | null; className?: string }) {
  const unit = unitOf(metric);
  const text = formatValue(metric, value);
  const num = unit && text.endsWith(unit) ? text.slice(0, -unit.length).trim() : text;
  return (
    <p className={`big-value ${className ?? ''}`}>
      {num}
      {unit && num !== '—' && <span className="unit">{unit}</span>}
    </p>
  );
}

/** One live value with its age and state labels (WEB-FR-12, 13). */
export function MetricCard({ metric, view, range }: { metric: Metric; view: MetricView; range?: Range }) {
  const title = METRIC_LABEL[metric];
  const level: Level | null = view.state === 'ok' && range && view.value !== null ? levelOf(view.value, range) : null;
  const pills: ReactNode[] = [];
  let body;
  if (view.state === 'ok') {
    if (level === 'outside')
      pills.push(<span key="s" className="pill pill-bad"><IconDanger />Nguy hiểm</span>);
    else if (level === 'near')
      pills.push(<span key="s" className="pill pill-warn" title="Gần chạm ngưỡng an toàn"><IconWarn />Cảnh báo</span>);
    else if (level === 'ok')
      pills.push(<span key="s" className="pill pill-ok"><IconOk />Bình thường</span>);
    body = (
      <>
        <BigValue metric={metric} value={view.value} className={level === 'outside' ? 'value-alert' : ''} />
        <p className="muted small">
          Cập nhật {formatAge(view.age_s)}
          {view.time_unverified && <span title="Thiết bị chưa đồng bộ giờ"> · giờ ước lượng</span>}
        </p>
      </>
    );
  } else if (view.state === 'stale') {
    pills.push(<span key="s" className="pill pill-gray"><IconClock />{LABEL_STALE}</span>);
    body = (
      <>
        <BigValue metric={metric} value={view.last_valid?.value ?? null} className="value-stale" />
        <p className="muted small">Đo lúc {formatDateTime(view.last_valid?.measured_at ?? view.last_valid?.received_at)}</p>
      </>
    );
  } else {
    pills.push(<span key="s" className="pill pill-gray"><IconSlash />{LABEL_INVALID}</span>);
    body = (
      <>
        <BigValue metric={metric} value={null} className="value-invalid" />
        {view.error_code && <p className="muted small">{ERROR_TEXT[view.error_code] ?? view.error_code}</p>}
        {view.last_valid && (
          <p className="muted small">
            Giá trị hợp lệ gần nhất: {formatValue(metric, view.last_valid.value)} ({formatAge(view.last_valid.age_s)})
          </p>
        )}
      </>
    );
  }
  if (metric === 'ph' && view.state !== 'no_data' && view.calibrated === false) {
    pills.push(
      <span key="c" className="pill pill-cal" title="Lần kiểm tra hiệu chuẩn gần nhất lệch quá 0,1 pH hoặc thiết bị đang dùng hệ số mặc định">
        <IconGauge />Chưa hiệu chuẩn
      </span>,
    );
  }
  return (
    <section className={`card metric-card ${level === 'outside' ? 'is-danger' : ''}`} aria-labelledby={`m-${metric}`}>
      <div className="card-head">
        <h2 id={`m-${metric}`}>{title}</h2>
        <div className="pills">{pills}</div>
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
    <span className={`status-line ${online ? '' : 'off'}`} title={lastSeen ? `Lần cuối nhận dữ liệu: ${formatDateTime(lastSeen)}` : 'Chưa nhận dữ liệu'}>
      <span className="dot" aria-hidden="true" />
      <span className="state">{online ? 'Online' : 'Offline'}</span>
      {lastSeen && <span>· cập nhật {formatDateTime(lastSeen)}</span>}
    </span>
  );
}
