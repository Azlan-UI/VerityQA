import { ConfigService } from '@nestjs/config';
import { createServer, type AddressInfo } from 'node:net';
import { MailService } from './mail.service';

describe('MailService', () => {
  it('sends nothing without a mail server', () => {
    const mail = new MailService(new ConfigService({ SMTP_HOST: '' }));
    expect(mail.isEnabled).toBe(false);
    expect(() => mail.sendLater('a@example.com', 'x', 'y')).not.toThrow();
  });

  it('delivers a message over SMTP', async () => {
    let end: (text: string) => void;
    const received = new Promise<string>((resolve) => (end = resolve));
    const server = createServer((socket) => {
      let text = '';
      let isData = false;
      socket.write('220 test\r\n');
      socket.on('data', (chunk) => {
        const line = chunk.toString();
        text += line;
        if (isData) {
          if (!text.includes('\r\n.\r\n')) return;
          isData = false;
          end(text);
          socket.write('250 ok\r\n');
        } else if (/^DATA/i.test(line)) {
          isData = true;
          socket.write('354 go\r\n');
        } else socket.write(/^QUIT/i.test(line) ? '221 bye\r\n' : '250 ok\r\n');
      });
    });
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    const mail = new MailService(
      new ConfigService({
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: (server.address() as AddressInfo).port,
        MAIL_FROM: 'VerityQA <qa@example.com>',
      }),
    );
    mail.sendLater('person@example.com', 'Hello', 'Your code is 123456.');
    const text = await received;
    server.close();
    expect(text).toContain('RCPT TO:<person@example.com>');
    expect(text).toContain('Your code is 123456.');
  });
});
