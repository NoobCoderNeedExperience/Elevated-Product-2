import { useState, type FormEvent } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { authErrorText, useAuth } from '../lib/auth';

export function LoginPage() {
  const auth = useAuth();
  const [params] = useSearchParams();
  const next = params.get('next');
  const target = next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (auth.user) return <Navigate to={target} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await auth.signInEmail!(email.trim(), password);
    } catch (err) {
      setError(authErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-wrap" id="main">
      <div className="login-card">
        <h1>Elevated Smart Aquarium</h1>
        <p className="muted">Đăng nhập để xem nhiệt độ và pH của bể cá.</p>
        {auth.mode === 'firebase' ? (
          <>
            <form onSubmit={submit} className="form" noValidate>
              <label>
                E-mail
                <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              <label>
                Mật khẩu
                <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
              </label>
              <button className="btn btn-primary" type="submit" disabled={busy || !email || !password}>
                {busy ? 'Đang đăng nhập…' : 'Đăng nhập'}
              </button>
            </form>
            <div className="divider">hoặc</div>
            <button
              className="btn"
              type="button"
              disabled={busy}
              onClick={async () => {
                setError(null);
                try {
                  await auth.signInGoogle!();
                } catch (err) {
                  setError(authErrorText(err));
                }
              }}
            >
              Đăng nhập bằng Google
            </button>
          </>
        ) : (
          <div className="demo-login">
            <p className="tag tag-warn">Chế độ demo: chỉ dùng với máy chủ chạy <code>npm run demo</code></p>
            <button className="btn btn-primary" type="button" onClick={() => auth.signInDemo!('admin')}>
              Vào với vai trò Quản trị
            </button>
            <button className="btn" type="button" onClick={() => auth.signInDemo!('viewer')}>
              Vào với vai trò Người xem
            </button>
            <button className="btn" type="button" onClick={() => auth.signInDemo!('analyst')}>
              Vào với vai trò Phân tích
            </button>
          </div>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </main>
  );
}
