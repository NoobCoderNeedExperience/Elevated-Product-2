// Configuration from environment variables. See backend/.env.example.
export type StoreKind = 'memory' | 'rtdb';
export type AuthMode = 'firebase' | 'dev';
export type MailTransportKind = 'smtp' | 'log' | 'memory';

export interface Config {
  port: number;
  production: boolean;
  demo: boolean;
  /** Demo mode's built-in device that sends a normal reading every 15 s. Off with --no-device or DEMO_DEVICE=false,
   *  so the device simulator can drive the tank alone. */
  demoDevice: boolean;
  store: StoreKind;
  authMode: AuthMode;
  firebase: {
    projectId: string | undefined;
    databaseUrl: string | undefined;
    /** Service-account JSON in base64, for hosts without a key file. Never commit it. */
    serviceAccountBase64: string | undefined;
  };
  corsOrigins: string[];
  publicWebUrl: string;
  serveWebDir: string | undefined;
  jobsEnabled: boolean;
  mail: {
    transport: MailTransportKind;
    from: string;
    smtp: { host?: string; port: number; secure: boolean; user?: string; pass?: string };
  };
  trustProxy: boolean;
}

function bool(v: string | undefined, dflt: boolean): boolean {
  if (v === undefined || v === '') return dflt;
  return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, argv: string[] = process.argv): Config {
  const demo = argv.includes('--demo') || bool(env.DEMO_MODE, false);
  const demoDevice = demo && !argv.includes('--no-device') && bool(env.DEMO_DEVICE, true);
  const production = env.NODE_ENV === 'production';
  const store = (env.STORE ?? (demo ? 'memory' : 'rtdb')) as StoreKind;
  const authMode = (env.AUTH_MODE ?? (demo ? 'dev' : 'firebase')) as AuthMode;
  if (!['memory', 'rtdb'].includes(store)) throw new Error(`STORE must be memory or rtdb, got ${store}`);
  if (!['firebase', 'dev'].includes(authMode)) throw new Error(`AUTH_MODE must be firebase or dev, got ${authMode}`);
  if (production && authMode === 'dev') {
    throw new Error('AUTH_MODE=dev is refused when NODE_ENV=production: it lets anyone sign in as anyone.');
  }
  if (production && store === 'memory' && !demo) {
    throw new Error('STORE=memory loses all data on restart; use rtdb in production (WEB-NFR-06).');
  }
  const transport = (env.MAIL_TRANSPORT ?? (env.SMTP_HOST ? 'smtp' : demo ? 'memory' : 'log')) as MailTransportKind;
  return {
    port: Number(env.PORT ?? 8080),
    production,
    demo,
    demoDevice,
    store,
    authMode,
    firebase: {
      projectId: env.FIREBASE_PROJECT_ID,
      databaseUrl: env.FIREBASE_DATABASE_URL,
      serviceAccountBase64: env.FIREBASE_SERVICE_ACCOUNT_BASE64,
    },
    corsOrigins: (env.CORS_ORIGINS ?? 'http://localhost:5173')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    publicWebUrl: env.PUBLIC_WEB_URL ?? 'http://localhost:5173',
    serveWebDir: env.SERVE_WEB_DIR || undefined,
    jobsEnabled: bool(env.JOBS_ENABLED, true),
    mail: {
      transport,
      from: env.MAIL_FROM ?? 'Elevated Aquarium <no-reply@example.com>',
      smtp: {
        host: env.SMTP_HOST,
        port: Number(env.SMTP_PORT ?? 587),
        secure: bool(env.SMTP_SECURE, false),
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    },
    trustProxy: bool(env.TRUST_PROXY, production),
  };
}
