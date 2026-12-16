/**
 * Formularios públicos del sitio (Contacto, IETE y Discipulados).
 *
 * Cada uno manda un mail a la casilla de la iglesia (MAIL_TO, por defecto
 * info@corazondefuego.com) con su propio asunto, para poder filtrarlos en la
 * bandeja. El mail sale desde la misma casilla y con Reply-To del visitante:
 * "Responder" le contesta directo a quien llenó el formulario.
 *
 * Los mensajes que ve el visitante están acá para que la página sin JavaScript
 * (redirect con ?enviado=…) y la versión con JavaScript digan lo mismo.
 */
import { isValidAddress } from './mailer';

export type FormId = 'contacto' | 'iete' | 'discipulados';

type Field = {
  name: string;
  label: string;
  required?: boolean;
  max: number;
  multiline?: boolean;
};

type FormDef = {
  /** Página a la que vuelve el redirect cuando no hay JavaScript. */
  page: string;
  /** Asunto del mail; se le agrega el nombre de quien escribe. */
  subject: string;
  fields: Field[];
  /** Arma el nombre a mostrar a partir de los campos ya limpios. */
  name: (values: Record<string, string>) => string;
  /** Pide tildar el aviso de privacidad (casilla `privacidad`). */
  consent?: boolean;
  success: string;
};

const inscripcion: Field[] = [
  { name: 'whatsapp', label: 'WhatsApp', required: true, max: 40 },
  { name: 'email', label: 'Correo electrónico', required: true, max: 254 },
  { name: 'nombres', label: 'Nombres', required: true, max: 120 },
  { name: 'apellido1', label: 'Primer apellido', required: true, max: 80 },
  { name: 'apellido2', label: 'Segundo apellido', max: 80 },
];

const fullName = (v: Record<string, string>) => [v.nombres, v.apellido1, v.apellido2].filter(Boolean).join(' ');

export const FORMS: Record<FormId, FormDef> = {
  contacto: {
    page: '/contact',
    subject: 'Contacto web',
    fields: [
      { name: 'nombre', label: 'Nombre', required: true, max: 120 },
      { name: 'email', label: 'Correo electrónico', required: true, max: 254 },
      { name: 'mensaje', label: 'Mensaje', required: true, max: 5000, multiline: true },
    ],
    name: (v) => v.nombre,
    success: 'Gracias, recibimos tu mensaje. Te respondemos a la brevedad.',
  },
  iete: {
    page: '/institucional/iete',
    subject: 'Inscripción IETE',
    fields: inscripcion,
    name: fullName,
    consent: true,
    success: 'Gracias, recibimos tu solicitud. Te escribimos a la brevedad.',
  },
  discipulados: {
    page: '/institucional/discipulados',
    subject: 'Inscripción Discipulados',
    fields: inscripcion,
    name: fullName,
    consent: true,
    success: 'Gracias, recibimos tu solicitud. Te escribimos a la brevedad.',
  },
};

export const isFormId = (value: string): value is FormId => Object.prototype.hasOwnProperty.call(FORMS, value);

/** Campo trampa: invisible para las personas, los bots lo llenan. */
export const HONEYPOT_FIELD = 'sitio_web';

export type FormResult = 'ok' | 'invalido' | 'limite' | 'error';

export const resultMessage = (form: FormId, result: FormResult) => {
  switch (result) {
    case 'ok':
      return FORMS[form].success;
    case 'invalido':
      return 'Revisá los campos marcados con * y el correo, y volvé a enviarlo.';
    case 'limite':
      return 'Recibimos varios envíos seguidos desde tu conexión. Probá de nuevo en unos minutos.';
    default:
      return 'No pudimos enviarlo. Probá de nuevo en un rato o escribinos a info@corazondefuego.com.';
  }
};

/** Lee `?enviado=` de la URL para mostrar el resultado sin JavaScript. */
export const resultFromUrl = (url: URL): FormResult | null => {
  const value = url.searchParams.get('enviado');
  return value === 'ok' || value === 'invalido' || value === 'limite' || value === 'error' ? value : null;
};

/** Valida y limpia lo que mandó el formulario. `null` si falta algo o algo no cierra. */
export const readSubmission = (form: FormId, data: FormData) => {
  const def = FORMS[form];
  const values: Record<string, string> = {};

  for (const field of def.fields) {
    const raw = data.get(field.name);
    const text = typeof raw === 'string' ? raw : '';
    // Fuera caracteres de control (menos saltos de línea en los campos largos).
    const clean = (field.multiline ? text.replace(/\r\n?/g, '\n') : text.replace(/\s+/g, ' '))
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
      .trim();
    if (field.required && !clean) return null;
    if (clean.length > field.max) return null;
    values[field.name] = clean;
  }

  if (!isValidAddress(values.email)) return null;
  if (values.whatsapp !== undefined && !/^[0-9+()\-\s]{6,40}$/.test(values.whatsapp)) return null;
  if (def.consent && data.get('privacidad') === null) return null;

  return values;
};

/** Cuerpo del mail: un campo por línea y el mensaje al final. */
export const mailText = (form: FormId, values: Record<string, string>, sentAt = new Date()) => {
  const def = FORMS[form];
  const short = def.fields.filter((f) => !f.multiline);
  const long = def.fields.filter((f) => f.multiline);
  const when = sentAt.toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'long', timeStyle: 'short' });

  return [
    `Formulario: ${def.subject} (${def.page})`,
    `Enviado: ${when}`,
    '',
    ...short.map((f) => `${f.label}: ${values[f.name] || '-'}`),
    ...long.flatMap((f) => ['', `${f.label}:`, values[f.name]]),
    '',
    '--',
    'Para contestar, respondé este mail: la respuesta le llega a quien completó el formulario.',
  ].join('\n');
};

export const mailSubject = (form: FormId, values: Record<string, string>) =>
  `${FORMS[form].subject} · ${FORMS[form].name(values)}`;
