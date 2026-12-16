/**
 * Recibe los formularios públicos (Contacto, IETE y Discipulados) y los manda
 * por mail a la casilla de la iglesia. Ver `src/lib/forms.ts`.
 *
 * Responde JSON si el pedido lo pide (el script de la página, que muestra el
 * resultado sin recargar) y si no, redirige a la página con `?enviado=…`, así
 * el formulario funciona también sin JavaScript.
 *
 * El origen lo controla el middleware, igual que en el panel.
 */
import type { APIRoute } from 'astro';
import { readEnv } from '../../lib/env';
import { allowFormSend } from '../../lib/form-throttle';
import {
  FORMS,
  HONEYPOT_FIELD,
  isFormId,
  mailSubject,
  mailText,
  readSubmission,
  resultMessage,
  type FormId,
  type FormResult,
} from '../../lib/forms';
import { clientIp } from '../../lib/login-throttle';
import { isValidAddress, sendMail } from '../../lib/mailer';

const DEFAULT_MAIL_TO = 'info@corazondefuego.com';

const smtpConfig = () => {
  const host = readEnv('SMTP_HOST');
  const user = readEnv('SMTP_USER');
  const password = readEnv('SMTP_PASSWORD');
  const port = Number(readEnv('SMTP_PORT') || 465);
  if (!host || !user || !password || !Number.isInteger(port)) return null;
  return { host, port, user, password };
};

export const POST: APIRoute = async ({ request, redirect, clientAddress }) => {
  const wantsJson = (request.headers.get('accept') ?? '').includes('application/json');
  let form: FormId = 'contacto';

  const respond = (result: FormResult) => {
    if (wantsJson) {
      return new Response(JSON.stringify({ ok: result === 'ok', result, message: resultMessage(form, result) }), {
        status: result === 'ok' ? 200 : result === 'limite' ? 429 : result === 'invalido' ? 400 : 500,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    }
    return redirect(`${FORMS[form].page}?enviado=${result}#formulario`, 303);
  };

  let data: FormData;
  try {
    data = await request.formData();
  } catch {
    return respond('invalido');
  }

  const formId = String(data.get('formulario') ?? '');
  if (!isFormId(formId)) return respond('invalido');
  form = formId;

  // Un bot llenó el campo trampa: se le contesta como si hubiera salido bien
  // para que no aprenda a esquivarlo, y no se manda nada.
  if (String(data.get(HONEYPOT_FIELD) ?? '').trim()) return respond('ok');

  let ip = 'desconocida';
  try {
    ip = clientIp(request, clientAddress);
  } catch {
    // clientAddress no está disponible en todos los entornos.
  }

  const values = readSubmission(form, data);
  if (!values) return respond('invalido');
  if (!allowFormSend(ip)) return respond('limite');

  const config = smtpConfig();
  const mailTo = readEnv('MAIL_TO') || DEFAULT_MAIL_TO;
  const mailFrom = readEnv('MAIL_FROM') || config?.user || '';
  if (!config || !isValidAddress(mailTo) || !isValidAddress(mailFrom)) {
    console.error('Formulario: faltan SMTP_HOST, SMTP_USER o SMTP_PASSWORD, o MAIL_TO/MAIL_FROM no son válidos.');
    return respond('error');
  }

  try {
    await sendMail(config, {
      from: { name: 'Web Corazón de Fuego', address: mailFrom },
      to: mailTo,
      replyTo: { name: FORMS[form].name(values), address: values.email },
      subject: mailSubject(form, values),
      text: mailText(form, values),
    });
  } catch (error) {
    // El detalle (respuesta del servidor SMTP) va sólo al log del servidor.
    console.error(`Formulario ${form}: no se pudo enviar el mail.`, error);
    return respond('error');
  }

  return respond('ok');
};
