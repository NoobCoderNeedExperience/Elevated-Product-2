import { NavLink, Outlet, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useTank } from '../lib/context';
import { ROLE_LABEL } from '../lib/format';
import { BrandMark, TAB_ICONS } from './Icons';

const LINKS = [
  { to: '/', label: 'Tổng quan', end: true },
  { to: '/analytics', label: 'Phân tích' },
  { to: '/alerts', label: 'Cảnh báo' },
  { to: '/settings', label: 'Cài đặt' },
];

export function withTank(path: string, tankId: string | null, extra?: Record<string, string>): string {
  const q = new URLSearchParams(extra);
  if (tankId) q.set('tank', tankId);
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

export function Layout() {
  const { user, signOut } = useAuth();
  const { me, tankId, role, loading, error } = useTank();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        Bỏ qua thanh điều hướng
      </a>
      <header className="topbar">
        <div className="topbar-inner">
        <div className="brand" aria-label="Elevated Smart Aquarium">
          <BrandMark />
          <span>Elevated Aquarium</span>
        </div>
        <nav aria-label="Trang chính" className="nav">
          {LINKS.map((l) => (
            <NavLink key={l.to} to={withTank(l.to, tankId)} end={l.end} className={({ isActive }) => (isActive ? 'active' : undefined)}>
              {TAB_ICONS[l.to]}
              <span>{l.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="userbox">
          {me && me.tanks.length > 1 && (
            <label className="tank-select">
              <span className="sr-only">Chọn bể</span>
              <select
                value={tankId ?? ''}
                onChange={(e) => {
                  const next = new URLSearchParams(params);
                  next.set('tank', e.target.value);
                  setParams(next);
                }}
              >
                {me.tanks.map((t) => (
                  <option key={t.tank_id} value={t.tank_id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <span className="user-email" title={user?.email ?? ''}>
            {user?.email}
            {role && <span className="role-tag">{ROLE_LABEL[role]}</span>}
          </span>
          <button
            type="button"
            className="btn btn-ghost small"
            onClick={async () => {
              await signOut();
              navigate('/login', { replace: true });
            }}
          >
            Đăng xuất
          </button>
        </div>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        {loading && !me ? (
          <p className="muted" role="status">Đang tải…</p>
        ) : error && !me ? (
          <div className="panel error" role="alert">Không tải được thông tin tài khoản: {error}</div>
        ) : me && me.tanks.length === 0 ? (
          <div className="panel">
            <h1>Chưa có bể nào</h1>
            <p>Tài khoản {user?.email} chưa được thêm vào bể nào. Nhờ quản trị viên của bể thêm e-mail này trong trang Cài đặt.</p>
          </div>
        ) : (
          <Outlet />
        )}
      </main>
      <footer className="footer muted">Giờ hiển thị theo múi giờ Việt Nam (UTC+7).</footer>
    </div>
  );
}
