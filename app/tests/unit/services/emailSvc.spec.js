const fs = require('fs');
const nodemailer = require('nodemailer');
const os = require('os');
const path = require('path');

const EmailConnection = require('../../../src/services/emailConn');
const EmailService = require('../../../src/services/emailSvc');

const emailService = new EmailService();

const message = {
  attachments: [{
    content: 'aGVsbG8=',
    contentType: 'text/plain',
    encoding: 'base64',
    filename: 'hello.txt'
  }],
  bcc: ['bcc@example.com'],
  body: 'body',
  bodyType: 'text',
  cc: ['cc@example.com'],
  delayTS: 1,
  encoding: 'utf-8',
  from: 'sender@example.com',
  priority: 'high',
  subject: 'subject',
  tag: 'tag',
  to: ['to@example.com']
};

const envelope = {
  attachments: [{
    content: 'aGVsbG8=',
    contentType: 'text/plain',
    encoding: 'base64',
    filename: 'hello.txt'
  }],
  bcc: ['bcc@example.com'],
  cc: ['cc@example.com'],
  encoding: 'utf-8',
  from: 'sender@example.com',
  priority: 'high',
  subject: 'subject',
  text: 'body',
  to: ['to@example.com']
};

describe('createEnvelope', () => {
  it('should map an API message to a nodemailer message', () => {
    expect(emailService.createEnvelope(message)).toEqual(envelope);
  });

  it('should place an html body in the html field', () => {
    const result = emailService.createEnvelope({ ...message, bodyType: 'html', body: '<p>body</p>' });
    expect(result.html).toEqual('<p>body</p>');
    expect(result).not.toHaveProperty('text');
  });

  it('should drop fields that are not part of the API message', () => {
    const result = emailService.createEnvelope({
      ...message,
      alternatives: [{ path: '/etc/passwd' }],
      amp: 'amp',
      headers: [{ key: 'X-Injected', value: 'yes' }],
      html: '<p>extra</p>',
      icalEvent: 'ical',
      raw: 'From: anyone@example.com\r\n\r\nraw',
      replyTo: 'reply@example.com',
      sender: 'anyone@example.com'
    });
    expect(result).toEqual(envelope);
  });

  it('should keep only inline content in attachments', () => {
    const result = emailService.createEnvelope({
      ...message,
      attachments: [
        { filename: 'a.txt', content: 'a', path: '/etc/passwd', href: 'http://169.254.169.254/', raw: 'raw', httpHeaders: { a: 'b' } },
        { filename: 'b.txt', content: { path: '/etc/passwd' } },
        null
      ]
    });
    expect(result.attachments).toEqual([{ filename: 'a.txt', content: 'a' }, { filename: 'b.txt' }, {}]);
  });

  it('should not read local files into the composed message', async () => {
    const marker = 'LOCAL_FILE_CONTENTS_MARKER';
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ches-'));
    const file = path.join(dir, 'secret.txt');
    fs.writeFileSync(file, marker);

    try {
      const result = emailService.createEnvelope({
        ...message,
        alternatives: [{ contentType: 'text/plain', path: file }],
        attachments: [{ filename: 'a.txt', content: 'a', path: file }]
      });
      // A transport without file access restrictions, to show the envelope alone is safe
      const transport = nodemailer.createTransport({ streamTransport: true, buffer: true });
      const info = await transport.sendMail(result);
      const composed = info.message.toString();

      expect(composed).not.toContain(marker);
      expect(composed).not.toContain(Buffer.from(marker).toString('base64'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('EmailConnection', () => {
  it('should disable file and URL access on its transports', () => {
    const connection = new EmailConnection();
    [connection.pooledMailer, connection.singleMailer].forEach(mailer => {
      expect(mailer.options).toMatchObject({ disableFileAccess: true, disableUrlAccess: true });
    });
  });
});
