// User sign-in check. In production every request carries a Firebase ID token (WEB-FR-01,
// WEB-NFR-02). Dev mode, for local work and the demo only, accepts "dev:<uid>:<email>".
import type { Auth } from 'firebase-admin/auth';
import type { Store } from '../store/store.js';

export interface UserIdentity { uid: string; email: string | null }

export interface UserAuthProvider {
  readonly mode: 'firebase' | 'dev';
  verify(token: string): Promise<UserIdentity | null>;
  /** Find the uid of a person who already has an account, to add them to a tank. */
  uidForEmail(email: string): Promise<string | null>;
}

export class FirebaseUserAuth implements UserAuthProvider {
  readonly mode = 'firebase' as const;
  constructor(private auth: Auth) {}
  async verify(token: string) {
    try {
      const t = await this.auth.verifyIdToken(token);
      return { uid: t.uid, email: t.email?.toLowerCase() ?? null };
    } catch {
      return null;
    }
  }
  async uidForEmail(email: string) {
    try {
      return (await this.auth.getUserByEmail(email)).uid;
    } catch {
      return null;
    }
  }
}

const DEV_TOKEN = /^dev:([A-Za-z0-9_-]{1,64}):([^\s:]{3,254})$/;

export class DevUserAuth implements UserAuthProvider {
  readonly mode = 'dev' as const;
  constructor(private store: Store) {}
  async verify(token: string) {
    const m = DEV_TOKEN.exec(token);
    return m ? { uid: m[1]!, email: m[2]!.toLowerCase() } : null;
  }
  async uidForEmail(email: string) {
    return (await this.store.findUserByEmail(email))?.uid ?? null;
  }
}
