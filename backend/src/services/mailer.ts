// Alert e-mail. Sending runs on its own queue, so a slow or failing mail server never delays
// or fails telemetry. Each attempt times out after 10 s and is retried once (WEB-NFR-05).
import nodemailer from 'nodemailer';
import { EMAIL_TIMEOUT_MS } from '../domain/rules.js';
import type { Config } from '../config.js';

export interface MailMessage { to: string[]; subject: string; text: string }

export interface MailTransport {
  send(msg: MailMessage): Promise<void>;
}

export class SmtpTransport implements MailTransport {
  private t: ReturnType<typeof nodemailer.createTransport>;
  constructor(private cfg: Config['mail']) {
    this.t = nodemailer.createTransport({
      host: cfg.smtp.host,
      port: cfg.smtp.port,
      secure: cfg.smtp.secure,
      auth: cfg.smtp.user ? { user: cfg.smtp.user, pass: cfg.smtp.pass } : undefined,
      connectionTimeout: EMAIL_TIMEOUT_MS,
      greetingTimeout: EMAIL_TIMEOUT_MS,
      socketTimeout: EMAIL_TIMEOUT_MS,
    });
  }
  async send(msg: MailMessage) {
    await this.t.sendMail({ from: this.cfg.from, to: msg.to.join(', '), subject: msg.subject, text: msg.text });
  }
}

export class LogTransport implements MailTransport {
  async send(msg: MailMessage) {
    console.log(`[mail] to=${msg.to.join(',')} subject=${msg.subject}`);
  }
}

/** Keeps messages in memory; tests can also make it slow or failing. */
export class MemoryTransport implements MailTransport {
  sent: MailMessage[] = [];
  attempts = 0;
  delayMs = 0;
  failTimes = 0;
  async send(msg: MailMessage) {
    this.attempts++;
    if (this.delayMs > 0) await new Promise((r) => setTimeout(r, this.delayMs));
    if (this.failTimes > 0) {
      this.failTimes--;
      throw new Error('simulated mail failure');
    }
    this.sent.push(msg);
  }
}

export function createTransport(cfg: Config['mail']): MailTransport {
  if (cfg.transport === 'smtp') return new SmtpTransport(cfg);
  if (cfg.transport === 'memory') return new MemoryTransport();
  return new LogTransport();
}

export class Mailer {
  private queue: Promise<void> = Promise.resolve();
  failures = 0;
  constructor(
    public transport: MailTransport,
    private timeoutMs = EMAIL_TIMEOUT_MS,
  ) {}

  private attempt(msg: MailMessage): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('mail timeout')), this.timeoutMs);
      timer.unref?.();
    });
    return Promise.race([this.transport.send(msg), timeout]).finally(() => clearTimeout(timer));
  }

  /** Queue a job that may build and send a message. Returns at once. */
  enqueue(job: () => Promise<MailMessage | null>): void {
    this.queue = this.queue.then(async () => {
      try {
        const msg = await job();
        if (!msg || msg.to.length === 0) return;
        try {
          await this.attempt(msg);
        } catch {
          await this.attempt(msg); // one retry
        }
      } catch (e) {
        this.failures++;
        console.error(`[mail] not sent: ${(e as Error).message}`);
      }
    });
  }

  /** Resolves when every queued job has finished (tests, shutdown). */
  idle(): Promise<void> {
    return this.queue;
  }
}
