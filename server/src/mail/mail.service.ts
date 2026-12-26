import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';

const LOCAL = /^(localhost|127\.0\.0\.1)$/;

/** Sends mail through any SMTP server. Without SMTP_HOST there is no mail. */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transport: Transporter | null;
  private readonly from: string;

  constructor(config: ConfigService) {
    const host = config.get<string>('SMTP_HOST');
    const port = Number(config.get('SMTP_PORT') || 587);
    const user = config.get<string>('SMTP_USER');
    this.from = config.get<string>('MAIL_FROM') || `VerityQA <${user}>`;
    this.transport = host
      ? createTransport({
          host,
          port,
          secure: port === 465,
          // The password and the codes never travel unencrypted.
          requireTLS: port !== 465 && !LOCAL.test(host),
          auth: user
            ? { user, pass: config.get<string>('SMTP_PASSWORD') }
            : undefined,
          connectionTimeout: 10_000,
          greetingTimeout: 10_000,
          socketTimeout: 20_000,
        })
      : null;
  }

  get isEnabled(): boolean {
    return this.transport !== null;
  }

  /**
   * Does not wait: how long an answer takes must not tell which mail was sent.
   * The log names neither the address nor the text.
   */
  sendLater(to: string, subject: string, text: string): void {
    this.transport
      ?.sendMail({ from: this.from, to, subject, text })
      .catch((error: { code?: string; responseCode?: number }) =>
        this.logger.error(
          `Mail was not sent: ${error.code ?? 'error'} ${error.responseCode ?? ''}`.trim(),
        ),
      );
  }
}
