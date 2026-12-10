// Sign-in. Production uses Firebase Authentication (WEB-FR-01). Dev mode (VITE_AUTH_MODE=dev)
// shows demo buttons that only work against the backend's `npm run demo` server.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export interface SessionUser { uid: string; email: string | null }

export interface AuthState {
  mode: 'firebase' | 'dev';
  user: SessionUser | null;
  loading: boolean;
  getToken: () => Promise<string | null>;
  signInEmail?: (email: string, password: string) => Promise<void>;
  signInGoogle?: () => Promise<void>;
  signInDemo?: (role: 'admin' | 'viewer' | 'analyst') => void;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthState | null>(null);

export function useAuth(): AuthState {
  const v = useContext(AuthContext);
  if (!v) throw new Error('AuthContext missing');
  return v;
}

const DEMO_KEY = 'elevated.demoUser';
export const DEMO_USERS = {
  admin: { uid: 'demo-admin', email: 'admin@demo.local' },
  viewer: { uid: 'demo-viewer', email: 'viewer@demo.local' },
  analyst: { uid: 'demo-analyst', email: 'analyst@demo.local' },
} as const;

function DevAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(() => {
    try {
      const raw = sessionStorage.getItem(DEMO_KEY);
      return raw ? (JSON.parse(raw) as SessionUser) : null;
    } catch {
      return null;
    }
  });
  const value = useMemo<AuthState>(
    () => ({
      mode: 'dev',
      user,
      loading: false,
      getToken: async () => (user ? `dev:${user.uid}:${user.email}` : null),
      signInDemo: (role) => {
        const u = DEMO_USERS[role];
        sessionStorage.setItem(DEMO_KEY, JSON.stringify(u));
        setUser({ ...u });
      },
      signOut: async () => {
        sessionStorage.removeItem(DEMO_KEY);
        setUser(null);
      },
    }),
    [user],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

function FirebaseAuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ user: SessionUser | null; loading: boolean }>({ user: null, loading: true });
  const [fb, setFb] = useState<null | {
    auth: import('firebase/auth').Auth;
    mod: typeof import('firebase/auth');
  }>(null);

  useEffect(() => {
    let unsub: (() => void) | undefined;
    (async () => {
      const [{ initializeApp }, mod] = await Promise.all([import('firebase/app'), import('firebase/auth')]);
      const app = initializeApp({
        apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
        authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
        projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
        appId: import.meta.env.VITE_FIREBASE_APP_ID,
      });
      const auth = mod.getAuth(app);
      auth.languageCode = 'vi';
      setFb({ auth, mod });
      unsub = mod.onAuthStateChanged(auth, (u) =>
        setState({ user: u ? { uid: u.uid, email: u.email } : null, loading: false }),
      );
    })().catch((e) => {
      console.error('Firebase init failed', e);
      setState({ user: null, loading: false });
    });
    return () => unsub?.();
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      mode: 'firebase',
      user: state.user,
      loading: state.loading,
      getToken: async () => (fb?.auth.currentUser ? fb.auth.currentUser.getIdToken() : null),
      signInEmail: async (email, password) => {
        if (!fb) throw new Error('Đang khởi tạo đăng nhập, thử lại sau giây lát');
        await fb.mod.signInWithEmailAndPassword(fb.auth, email, password);
      },
      signInGoogle: async () => {
        if (!fb) throw new Error('Đang khởi tạo đăng nhập, thử lại sau giây lát');
        await fb.mod.signInWithPopup(fb.auth, new fb.mod.GoogleAuthProvider());
      },
      signOut: async () => {
        if (fb) await fb.mod.signOut(fb.auth);
      },
    }),
    [state, fb],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const mode = import.meta.env.VITE_AUTH_MODE === 'firebase' ? 'firebase' : 'dev';
  return mode === 'firebase' ? <FirebaseAuthProvider>{children}</FirebaseAuthProvider> : <DevAuthProvider>{children}</DevAuthProvider>;
}

export function authErrorText(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found')) {
    return 'E-mail hoặc mật khẩu không đúng';
  }
  if (code.includes('too-many-requests')) return 'Bạn thử quá nhiều lần, vui lòng đợi một lúc';
  if (code.includes('popup-closed')) return 'Cửa sổ đăng nhập đã bị đóng';
  if (code.includes('network')) return 'Không có kết nối mạng';
  return (e as Error)?.message || 'Đăng nhập không thành công';
}
