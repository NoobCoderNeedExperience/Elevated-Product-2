import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AppRoutes } from '../src/App';
import { AuthContext, type AuthState } from '../src/lib/auth';
import { LABEL_INVALID, LABEL_STALE } from '../src/components/MetricCard';
import { REFRESH_MS } from '../src/pages/Dashboard';
import { alert, fakeApi, latest, metric, NOW } from './fakeApi';
import { renderApp } from './render';

afterEach(() => vi.useRealTimers());

describe('login (E2E-09, WEB-FR-01)', () => {
  it('sends a signed-out visitor to the login page and back after demo sign-in', async () => {
    const api = fakeApi();
    let user: AuthState['user'] = null;
    function Where() {
      const l = useLocation();
      return <div data-testid="where">{l.pathname + l.search}</div>;
    }
    const auth = (): AuthState => ({
      mode: 'dev', user, loading: false, getToken: async () => null,
      signInDemo: () => { user = { uid: 'demo-admin', email: 'admin@demo.local' }; rerender(tree()); },
      signOut: async () => undefined,
    });
    const tree = () => (
      <AuthContext.Provider value={auth()}>
        <MemoryRouter initialEntries={['/analytics?tank=tank-01&range=week']}>
          <AppRoutes api={api} />
          <Routes><Route path="*" element={<Where />} /></Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    );
    const { rerender } = render(tree());
    expect(await screen.findByRole('heading', { name: 'Elevated Smart Aquarium' })).toBeInTheDocument();
    expect(screen.getByTestId('where').textContent).toBe('/login?next=%2Fanalytics%3Ftank%3Dtank-01%26range%3Dweek');
    expect(api.latest).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Vào với vai trò Quản trị' }));
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/analytics?tank=tank-01&range=week'));
  });
});

describe('dashboard (E2E-02, E2E-03, WEB-FR-12..14, 23)', () => {
  it('shows values, the online badge and safe range', async () => {
    renderApp('/', fakeApi());
    expect(await screen.findByText(/26,1/)).toBeInTheDocument();
    expect(screen.getByText('Online')).toBeInTheDocument();
    expect(screen.getAllByText(/Ngưỡng an toàn/)).toHaveLength(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('labels stale and invalid values and an uncalibrated pH', async () => {
    const api = fakeApi('viewer', {
      latest: vi.fn(async () =>
        latest({
          device_online: false,
          temperature: metric({ state: 'stale', is_stale: true, age_s: 90, last_valid: { value: 25.4, measured_at: NOW, received_at: NOW, age_s: 90, time_unverified: false } }),
          ph: metric({ state: 'invalid', status: 'error', value: null, unit: 'pH', error_code: 'PH_OUT_OF_RANGE', calibrated: false }),
        }),
      ),
    });
    renderApp('/', api);
    expect(await screen.findByText(LABEL_STALE)).toBeInTheDocument();
    expect(screen.getByText(LABEL_INVALID)).toBeInTheDocument();
    expect(screen.getByText('Chưa hiệu chuẩn')).toBeInTheDocument();
    expect(screen.getByText('Offline')).toBeInTheDocument();
    expect(screen.getByText(/25,4/)).toBeInTheDocument();
  });

  it('shows a banner while an alert is active, linking to the alerts page', async () => {
    const api = fakeApi('viewer', { alerts: vi.fn(async () => ({ items: [alert()], active_count: 1 })) });
    renderApp('/?tank=tank-01', api);
    const banner = await screen.findByRole('alert');
    expect(banner).toHaveTextContent('Có 1 cảnh báo đang hoạt động');
    expect(banner).toHaveTextContent('Nghiêm trọng');
    expect(screen.getByRole('link', { name: 'Xem cảnh báo' })).toHaveAttribute('href', '/alerts?status=active&tank=tank-01');
  });

  it('refreshes every 15 seconds (E2E-11)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = fakeApi();
    renderApp('/', api);
    await screen.findByText(/26,1/);
    const before = api.latest.mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(REFRESH_MS); });
    expect(api.latest.mock.calls.length).toBe(before + 1);
  });
});

describe('analytics (E2E-06, WEB-FR-27..32)', () => {
  it('reads the range from the address and asks for hourly stats for a week', async () => {
    const api = fakeApi('analyst');
    renderApp('/analytics?tank=tank-01&range=week&end=2026-12-05', api);
    await waitFor(() => expect(api.stats).toHaveBeenCalled());
    const [tank, from, to, bucket] = api.stats.mock.calls[0]!;
    expect(tank).toBe('tank-01');
    expect(to).toBe('2026-12-05T16:59:59.999Z');
    expect(Date.parse(to as string) - Date.parse(from as string)).toBe(7 * 86_400_000);
    expect(bucket).toBe('1h');
  });

  it('exports CSV for the selected period', async () => {
    const api = fakeApi('viewer');
    renderApp('/analytics?range=day&end=2026-12-05', api);
    await waitFor(() => expect(api.stats).toHaveBeenCalled());
    await userEvent.click(screen.getByRole('button', { name: 'Số đo (CSV)' }));
    await waitFor(() => expect(api.download).toHaveBeenCalled());
    expect(api.download.mock.calls[0]![1]).toMatchObject({ format: 'csv', dataset: 'readings', to: '2026-12-05T16:59:59.999Z' });
  });
});

describe('alerts page (WEB-FR-24)', () => {
  it('lists alerts with the filter from the address', async () => {
    const api = fakeApi('viewer', {
      alerts: vi.fn(async () => ({ items: [alert(), alert({ alert_id: 'a2', type: 'device_offline', metric: 'device', severity: 'warning', status: 'resolved', resolved_at: NOW })], active_count: 1 })),
    });
    renderApp('/alerts?status=all', api);
    expect(await screen.findByText(/Không nhận được dữ liệu trong 45 giây/)).toBeInTheDocument();
    expect(api.alerts).toHaveBeenCalledWith('tank-01', 'all', expect.any(Number));
  });
});

describe('settings (E2E-08, WEB-FR-15..17, 33)', () => {
  it('is read-only for a viewer', async () => {
    const api = fakeApi('viewer');
    renderApp('/settings', api);
    expect(await screen.findByText(/Chỉ quản trị viên/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole('spinbutton')[0]).toHaveValue(24));
    for (const input of screen.getAllByRole('spinbutton')) expect(input).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Lưu cài đặt' })).toBeNull();
    expect(screen.queryByRole('heading', { name: /Thành viên/ })).toBeNull();
  });

  it('lets an admin save valid thresholds and blocks an inverted range', async () => {
    const api = fakeApi('admin');
    renderApp('/settings', api);
    await waitFor(() => expect(screen.getAllByRole('spinbutton')[0]).toHaveValue(24));
    const [tmin] = screen.getAllByRole('spinbutton');
    await userEvent.clear(tmin!);
    await userEvent.type(tmin!, '29');
    expect(screen.getByText(/nhỏ hơn/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu cài đặt' })).toBeDisabled();
    await userEvent.clear(tmin!);
    await userEvent.type(tmin!, '25');
    await userEvent.click(screen.getByRole('button', { name: 'Lưu cài đặt' }));
    expect(await screen.findByText('Đã lưu cài đặt')).toBeInTheDocument();
    expect(api.saveSettings).toHaveBeenCalledWith('tank-01', expect.objectContaining({ thresholds: { temperature: { min: 25, max: 28 }, ph: { min: 6.5, max: 7.5 } } }));
  });
});
