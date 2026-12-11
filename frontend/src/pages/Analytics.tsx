import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { PeriodSummary, Settings, StatsSeries } from '../lib/api';
import { useApi, usePrefersReducedMotion, useTank } from '../lib/context';
import { METRIC_LABEL, formatAxisTime, formatDateTime, formatDuration, formatValue, movingAverage, TIME_ZONE, type Metric } from '../lib/format';

type RangeKey = 'day' | 'week';
const SPAN: Record<RangeKey, number> = { day: 86_400_000, week: 7 * 86_400_000 };
/** Moving-average window in buckets: 15 min for a day (1-min buckets), 6 h for a week (1-h buckets). */
const MA_WINDOW: Record<RangeKey, number> = { day: 15, week: 6 };

/** End of the selected local day (Vietnam, UTC+7, no DST), or now. */
export function periodFor(range: RangeKey, end: string | null, nowMs = Date.now()) {
  let toMs = nowMs;
  if (end && /^\d{4}-\d{2}-\d{2}$/.test(end)) {
    const endOfDayUtc = Date.parse(`${end}T23:59:59Z`) - 7 * 3_600_000 + 999;
    if (!Number.isNaN(endOfDayUtc)) toMs = Math.min(endOfDayUtc, nowMs);
  }
  const fromMs = toMs - SPAN[range];
  return { from: new Date(fromMs).toISOString(), to: new Date(toMs).toISOString(), fromMs, toMs };
}

function todayLocal(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(new Date());
}

export function AnalyticsPage() {
  const api = useApi();
  const { tankId } = useTank();
  const [params, setParams] = useSearchParams();
  const range: RangeKey = params.get('range') === 'week' ? 'week' : 'day';
  const end = params.get('end');
  const [series, setSeries] = useState<StatsSeries | null>(null);
  const [summary, setSummary] = useState<PeriodSummary | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const reduced = usePrefersReducedMotion();
  const period = useMemo(() => periodFor(range, end), [range, end]);

  const setParam = (k: string, v: string | null) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next); // WEB-FR-32: the filter lives in the address
  };

  const load = useCallback(async () => {
    if (!tankId) return;
    setLoading(true);
    try {
      const [s, sum, st] = await Promise.all([
        api.stats(tankId, period.from, period.to, range === 'day' ? '1m' : '1h'),
        api.summary(tankId, period.from, period.to),
        api.settings(tankId),
      ]);
      setSeries(s);
      setSummary(sum);
      setSettings(st);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [api, tankId, period.from, period.to, range]);

  useEffect(() => void load(), [load]);

  const data = useMemo(() => {
    if (!series) return [];
    const temps = series.items.map((i) => i.temperature.avg);
    const phs = series.items.map((i) => i.ph.avg);
    const tMa = movingAverage(temps, MA_WINDOW[range]);
    const pMa = movingAverage(phs, MA_WINDOW[range]);
    return series.items.map((i, k) => ({ t: Date.parse(i.bucket_start), temperature: temps[k], temperature_ma: tMa[k], ph: phs[k], ph_ma: pMa[k] }));
  }, [series, range]);

  async function exportData(format: 'csv' | 'json', dataset: string) {
    if (!tankId) return;
    try {
      const name = await api.download(tankId, { from: period.from, to: period.to, format, dataset });
      setNotice(`Đã tải ${name}`);
    } catch (e) {
      setNotice(`Không xuất được: ${(e as Error).message}`);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>Phân tích</h1>
        <div className="filters">
          <div className="segmented" role="group" aria-label="Khoảng thời gian">
            {(['day', 'week'] as const).map((r) => (
              <button key={r} type="button" aria-pressed={range === r} onClick={() => setParam('range', r)}>
                {r === 'day' ? '1 ngày' : '1 tuần'}
              </button>
            ))}
          </div>
          <label className="inline">
            Đến ngày
            <input type="date" value={end ?? ''} max={todayLocal()} onChange={(e) => setParam('end', e.target.value || null)} />
          </label>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(window.location.href);
                setNotice('Đã sao chép liên kết của bộ lọc này');
              } catch {
                setNotice('Hãy sao chép địa chỉ trên thanh trình duyệt để chia sẻ');
              }
            }}
          >
            Sao chép liên kết
          </button>
        </div>
      </div>
      <p className="muted small">
        Từ {formatDateTime(period.from)} đến {formatDateTime(period.to)} · {range === 'day' ? 'mỗi điểm là 1 phút' : 'mỗi điểm là 1 giờ'}, đường trung bình trượt{' '}
        {range === 'day' ? '15 phút' : '6 giờ'}
      </p>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <div className="panel error" role="alert">
          Không tải được thống kê: {error}
        </div>
      )}
      {loading && !series && <p className="muted" role="status">Đang tải…</p>}
      {series && (
        <div className="grid-1">
          {(['temperature', 'ph'] as const).map((m) => (
            <ChartCard
              key={m}
              metric={m}
              data={data}
              range={range}
              reduced={reduced}
              thresholds={settings?.thresholds[m]}
              stats={summary?.[m]}
              empty={series.items.length === 0}
            />
          ))}
        </div>
      )}
      {summary && <SummaryTable summary={summary} />}
      <section className="card" aria-labelledby="export-h">
        <h2 id="export-h">Xuất dữ liệu</h2>
        <p className="muted small">Số đo chi tiết, thống kê 1 phút và cờ chất lượng của khoảng thời gian đang chọn.</p>
        <div className="row-wrap">
          <button className="btn" type="button" onClick={() => exportData('csv', 'readings')}>Số đo (CSV)</button>
          <button className="btn" type="button" onClick={() => exportData('csv', 'stats')}>Thống kê (CSV)</button>
          <button className="btn" type="button" onClick={() => exportData('json', 'all')}>Tất cả (JSON)</button>
        </div>
      </section>
    </div>
  );
}

function SummaryTable({ summary }: { summary: PeriodSummary }) {
  return (
    <section className="card" aria-labelledby="sum-h">
      <h2 id="sum-h">Tóm tắt</h2>
      <details className="more">
        <summary>Xem bảng số liệu đầy đủ</summary>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">Chỉ số</th>
              <th scope="col">Nhỏ nhất</th>
              <th scope="col">Trung bình</th>
              <th scope="col">Lớn nhất</th>
              <th scope="col">Thời gian ngoài ngưỡng</th>
              <th scope="col">Mẫu hợp lệ / lỗi</th>
            </tr>
          </thead>
          <tbody>
            {(['temperature', 'ph'] as const).map((m) => {
              const s = summary[m];
              return (
                <tr key={m}>
                  <th scope="row">{METRIC_LABEL[m]}</th>
                  <td>{formatValue(m, s.min)}</td>
                  <td>{formatValue(m, s.avg)}</td>
                  <td>{formatValue(m, s.max)}</td>
                  <td>{formatDuration(s.time_out_of_range_s)}</td>
                  <td>
                    {s.valid_count.toLocaleString('vi-VN')} / {(s.error_count + s.missing_count).toLocaleString('vi-VN')}
                    {s.excluded_count > 0 && <span className="muted"> · {s.excluded_count.toLocaleString('vi-VN')} chưa hiệu chuẩn</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      </details>
    </section>
  );
}

function headline(metric: Metric, stats?: PeriodSummary[Metric]): string | null {
  if (!stats || stats.valid_count === 0) return null;
  if (stats.time_out_of_range_s <= 0) return `${METRIC_LABEL[metric]} nằm trong ngưỡng an toàn suốt khoảng này.`;
  return `${METRIC_LABEL[metric]} ra ngoài ngưỡng an toàn tổng cộng ${formatDuration(stats.time_out_of_range_s)}.`;
}

function ChartCard(props: {
  metric: Metric;
  data: Array<Record<string, number | null>>;
  range: RangeKey;
  reduced: boolean;
  thresholds?: { min: number; max: number };
  stats?: PeriodSummary[Metric];
  empty: boolean;
}) {
  const { metric, data, range, reduced, thresholds, stats, empty } = props;
  const color = metric === 'temperature' ? '#f56300' : '#0066cc';
  const line = headline(metric, stats);
  return (
    <section className="card chart-card" aria-labelledby={`chart-${metric}`}>
      <h2 id={`chart-${metric}`}>{METRIC_LABEL[metric]}</h2>
      {line && <p className="chart-headline">{line}</p>}
      {empty ? (
        <p className="muted">Không có dữ liệu trong khoảng này.</p>
      ) : (
        <div className="chart" role="img" aria-label={`Biểu đồ ${METRIC_LABEL[metric]} theo thời gian, kèm đường trung bình trượt`}>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
              <CartesianGrid vertical={false} stroke="#e8e8ed" />
              <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} scale="time" tickFormatter={(v) => formatAxisTime(v, range)} minTickGap={40} axisLine={false} tickLine={false} />
              <YAxis width={44} domain={['auto', 'auto']} axisLine={false} tickLine={false} tickFormatter={(v: number) => (metric === 'temperature' ? v.toFixed(1) : v.toFixed(2))} />
              <Tooltip
                labelFormatter={(v) => formatDateTime(Number(v))}
                formatter={(v: unknown, name: unknown) => [formatValue(metric, v as number), String(name)]}
              />
              {thresholds && <ReferenceArea y1={thresholds.min} y2={thresholds.max} fill="#34c759" fillOpacity={0.1} stroke="none" ifOverflow="extendDomain" />}
              <Line type="monotone" dataKey={`${metric}_ma`} name="Trung bình trượt" stroke={color} strokeWidth={2.5} dot={false} isAnimationActive={!reduced} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      {thresholds && (
        <p className="muted small">
          Dải xanh nhạt: ngưỡng an toàn {formatValue(metric, thresholds.min)} – {formatValue(metric, thresholds.max)}
        </p>
      )}
      {stats && stats.valid_count > 0 && (
        <dl className="figures">
          <div><dt>Nhỏ nhất</dt><dd>{formatValue(metric, stats.min)}</dd></div>
          <div><dt>Trung bình</dt><dd>{formatValue(metric, stats.avg)}</dd></div>
          <div><dt>Lớn nhất</dt><dd>{formatValue(metric, stats.max)}</dd></div>
        </dl>
      )}
    </section>
  );
}
