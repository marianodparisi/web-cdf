/**
 * Envío de mails por SMTP, sin dependencias.
 *
 * Los formularios públicos mandan un mail por envío, así que alcanza con un
 * cliente chico sobre `node:tls`: evita sumar un paquete (y sus avisos de
 * `npm audit`) para algo de cien líneas.
 *
 * Puerto 465: TLS desde el primer byte (Hostinger). Cualquier otro puerto:
 * conexión en claro y STARTTLS obligatorio; si el servidor no lo ofrece, no se
 * manda la contraseña.
 *
 * Nada de lo que escribe el visitante va en una cabecera sin pasar por
 * `headerText` o `assertAddress`: así no puede agregar destinatarios ni
 * cabeceras con saltos de línea.
 */
import { Buffer } from 'node:buffer';
import crypto from 'node:crypto';
import net from 'node:net';
import tls from 'node:tls';

export type SmtpConfig = {
  host: string;
  port: number;
  user: string;
  password: string;
};

export type Mail = {
  from: { name: string; address: string };
  to: string;
  replyTo?: { name: string; address: string };
  subject: string;
  text: string;
};

const TIMEOUT_MS = 20_000;

/** Una dirección simple, sin espacios, comillas, comas ni saltos de línea. */
const ADDRESS = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

export const isValidAddress = (value: string) => value.length <= 254 && ADDRESS.test(value);

const assertAddress = (value: string) => {
  if (!isValidAddress(value)) throw new Error('Dirección de correo inválida');
  return value;
};

/**
 * Texto para una cabecera: sin saltos de línea y, si no es ASCII simple, en
 * palabras codificadas (RFC 2047) de hasta 75 caracteres, plegadas en líneas.
 */
const headerText = (value: string) => {
  const clean = value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 300);
  if (/^[\x20-\x7e]*$/.test(clean) && !/[=?"]/.test(clean)) return clean;

  const words: string[] = [];
  let chunk = '';
  for (const char of clean) {
    if (Buffer.byteLength(chunk + char, 'utf8') > 45) {
      words.push(chunk);
      chunk = '';
    }
    chunk += char;
  }
  if (chunk) words.push(chunk);
  return words.map((w) => `=?UTF-8?B?${Buffer.from(w, 'utf8').toString('base64')}?=`).join('\r\n ');
};

const mailbox = ({ name, address }: { name: string; address: string }) => {
  const shown = headerText(name);
  const quoted = shown.startsWith('=?') ? shown : `"${shown}"`;
  return shown ? `${quoted} <${assertAddress(address)}>` : `<${assertAddress(address)}>`;
};

const wrap76 = (base64: string) => base64.replace(/.{1,76}/g, '$&\r\n');

export const buildMessage = (mail: Mail, now = new Date()) => {
  const fromDomain = assertAddress(mail.from.address).split('@')[1];
  const headers = [
    `From: ${mailbox(mail.from)}`,
    `To: <${assertAddress(mail.to)}>`,
    ...(mail.replyTo ? [`Reply-To: ${mailbox(mail.replyTo)}`] : []),
    `Subject: ${headerText(mail.subject)}`,
    `Date: ${now.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${crypto.randomUUID()}@${fromDomain}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
  ];
  // Base64 no tiene puntos, así que ninguna línea del cuerpo puede cortar el DATA.
  const body = wrap76(Buffer.from(mail.text.replace(/\r?\n/g, '\r\n'), 'utf8').toString('base64'));
  return `${headers.join('\r\n')}\r\n\r\n${body}`;
};

/** Lee respuestas SMTP (una o varias líneas `250-…` / `250 …`) de un socket. */
const replyReader = (socket: net.Socket | tls.TLSSocket) => {
  let buffer = '';
  let lines: string[] = [];
  const ready: { code: number; lines: string[] }[] = [];
  let waiting: ((reply: { code: number; lines: string[] }) => void) | null = null;
  let failed: Error | null = null;
  let fail: ((error: Error) => void) | null = null;

  const onData = (chunk: Buffer) => {
    buffer += chunk.toString('utf8');
    let index: number;
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index).replace(/\r$/, '');
      buffer = buffer.slice(index + 1);
      lines.push(line);
      if (/^\d{3}(?: |$)/.test(line)) {
        const reply = { code: Number(line.slice(0, 3)), lines };
        lines = [];
        if (waiting) {
          const resolve = waiting;
          waiting = null;
          fail = null;
          resolve(reply);
        } else {
          ready.push(reply);
        }
      }
    }
  };
  const onError = (error: Error) => {
    failed = error;
    if (fail) fail(error);
  };
  const onClose = () => onError(new Error('El servidor SMTP cerró la conexión'));

  socket.on('data', onData);
  socket.on('error', onError);
  socket.on('close', onClose);

  return {
    next: () =>
      new Promise<{ code: number; lines: string[] }>((resolve, reject) => {
        const queued = ready.shift();
        if (queued) return resolve(queued);
        if (failed) return reject(failed);
        waiting = resolve;
        fail = reject;
      }),
    detach: () => {
      socket.off('data', onData);
      socket.off('error', onError);
      socket.off('close', onClose);
    },
  };
};

const connect = (config: SmtpConfig) =>
  new Promise<net.Socket | tls.TLSSocket>((resolve, reject) => {
    const socket =
      config.port === 465
        ? tls.connect({ host: config.host, port: config.port, servername: config.host }, () => resolve(socket))
        : net.connect({ host: config.host, port: config.port }, () => resolve(socket));
    socket.once('error', reject);
    socket.setTimeout(TIMEOUT_MS, () => socket.destroy(new Error('Tiempo de espera agotado con el servidor SMTP')));
  });

const upgrade = (socket: net.Socket, host: string) =>
  new Promise<tls.TLSSocket>((resolve, reject) => {
    const secure = tls.connect({ socket, servername: host }, () => resolve(secure));
    secure.once('error', reject);
    secure.setTimeout(TIMEOUT_MS, () => secure.destroy(new Error('Tiempo de espera agotado con el servidor SMTP')));
  });

export const sendMail = async (config: SmtpConfig, mail: Mail) => {
  const message = buildMessage(mail);
  const ehloName = assertAddress(mail.from.address).split('@')[1];

  let socket = await connect(config);
  let reader = replyReader(socket);

  const write = (line: string) => socket.write(`${line}\r\n`);
  const expect = async (accepted: number[], step: string) => {
    const reply = await reader.next();
    if (!accepted.includes(reply.code)) {
      // El detalle va al log del servidor; no incluye la contraseña.
      throw new Error(`SMTP ${step}: ${reply.lines.join(' | ')}`);
    }
    return reply;
  };
  const command = async (line: string, accepted: number[], step = line.split(' ')[0]) => {
    write(line);
    return expect(accepted, step);
  };

  try {
    await expect([220], 'saludo');
    let ehlo = await command(`EHLO ${ehloName}`, [250]);

    if (!(socket instanceof tls.TLSSocket)) {
      if (!ehlo.lines.some((l) => /^250[- ]STARTTLS\b/i.test(l))) {
        throw new Error('El servidor SMTP no ofrece STARTTLS: no se manda la contraseña en claro');
      }
      await command('STARTTLS', [220]);
      reader.detach();
      socket = await upgrade(socket, config.host);
      reader = replyReader(socket);
      ehlo = await command(`EHLO ${ehloName}`, [250]);
    }

    const auth = ehlo.lines.find((l) => /^250[- ]AUTH\b/i.test(l)) ?? '';
    if (/\bPLAIN\b/i.test(auth)) {
      const token = Buffer.from(`\0${config.user}\0${config.password}`, 'utf8').toString('base64');
      await command(`AUTH PLAIN ${token}`, [235], 'AUTH PLAIN');
    } else {
      await command('AUTH LOGIN', [334]);
      await command(Buffer.from(config.user, 'utf8').toString('base64'), [334], 'AUTH LOGIN usuario');
      await command(Buffer.from(config.password, 'utf8').toString('base64'), [235], 'AUTH LOGIN contraseña');
    }

    await command(`MAIL FROM:<${assertAddress(mail.from.address)}>`, [250], 'MAIL FROM');
    await command(`RCPT TO:<${assertAddress(mail.to)}>`, [250, 251], 'RCPT TO');
    await command('DATA', [354]);
    socket.write(`${message}\r\n.\r\n`);
    await expect([250], 'fin de DATA');
    write('QUIT');
  } finally {
    socket.end();
    socket.destroy();
  }
};
