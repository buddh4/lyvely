import { createTransport } from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/** Delivers a mail. Pass your own to `createLyvelyServer` to use another provider, or to capture mails in tests. */
export interface MailTransport {
  send(message: MailMessage & { from: string }): Promise<void>;
}

/** Prints mails instead of sending them, so that links in them can be followed during development. */
const consoleTransport: MailTransport = {
  async send({ to, subject, text }) {
    console.log(`Mail to ${to}: ${subject}\n${text}`);
  },
};

function smtpTransport(url: string): MailTransport {
  const transport = createTransport(url);
  return {
    async send(message) {
      await transport.sendMail(message);
    },
  };
}

function resolveTransport(url: string) {
  return url === 'console' ? consoleTransport : smtpTransport(url);
}

export class Mailer {
  private readonly transport?: MailTransport;

  constructor(
    private readonly config: { from: string; url?: string },
    transport?: MailTransport
  ) {
    this.transport = transport ?? (config.url ? resolveTransport(config.url) : undefined);
  }

  /** Fails if no transport is configured, so that a mail is never lost silently. */
  async send(message: MailMessage) {
    if (!this.transport) throw new Error('Set LYVELY_SMTP_URL or mail.url to send mails');
    await this.transport.send({ ...message, from: this.config.from });
  }
}
