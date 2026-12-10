import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '../src/App';
import { AuthContext, type AuthState } from '../src/lib/auth';
import type { Api } from '../src/lib/api';

export function renderApp(path: string, api: Api, signedIn = true) {
  const auth: AuthState = {
    mode: 'dev',
    user: signedIn ? { uid: 'u1', email: 'u1@example.com' } : null,
    loading: false,
    getToken: async () => (signedIn ? 'dev:u1:u1@example.com' : null),
    signInDemo: () => undefined,
    signOut: async () => undefined,
  };
  return render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes api={api} />
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}
