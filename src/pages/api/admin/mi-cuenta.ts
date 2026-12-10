import type { APIRoute } from 'astro';
import {
  ADMIN_SESSION_MAX_AGE,
  changeOwnPassword,
  createAdminSessionValue,
  getAdminSessionCookie,
} from '../../../lib/admin-auth';
import { sessionAudience } from '../../../lib/site';
import { backTo, getSession } from '../../../lib/admin-guard';

const PATH = '/admin/mi-cuenta';

const readText = (form: FormData, field: string) => String(form.get(field) ?? '').trim();

export const POST: APIRoute = async (context) => {
  const session = getSession(context.locals);
  const form = await context.request.formData();

  const current = readText(form, 'actual');
  const next = readText(form, 'nueva');
  const repeat = readText(form, 'repetir');

  if (!current || !next) {
    return backTo(PATH, { error: 'Faltan datos. Poné tu contraseña de ahora y la nueva.' });
  }

  if (next.length < 8) {
    return backTo(PATH, { error: 'La contraseña nueva tiene que tener al menos 8 caracteres.' });
  }

  if (next !== repeat) {
    return backTo(PATH, { error: 'Las dos contraseñas nuevas no son iguales. Probá de nuevo.' });
  }

  if (next === current) {
    return backTo(PATH, { error: 'La contraseña nueva es igual a la de ahora.' });
  }

  try {
    const outcome = await changeOwnPassword(session.userId, current, next);

    if (outcome.result === 'wrong-password') {
      return backTo(PATH, { error: 'La contraseña de ahora no es correcta.' });
    }

    if (outcome.result === 'not-found') {
      return backTo('/admin', { error: 'Tu cuenta ya no está disponible.' });
    }

    // Las demás sesiones se cortaron; esta sigue con una cookie nueva.
    const { url } = context;
    context.cookies.set(
      getAdminSessionCookie(url),
      createAdminSessionValue({ id: session.userId, sessionVersion: outcome.sessionVersion }, sessionAudience(url)),
      {
        path: '/',
        httpOnly: true,
        sameSite: 'lax',
        secure: url.protocol === 'https:',
        maxAge: ADMIN_SESSION_MAX_AGE,
      }
    );

    return backTo(PATH, { ok: 'Listo, ya tenés una contraseña nueva. Se cerraron tus sesiones en otros dispositivos.' });
  } catch (error) {
    console.error('[admin] error cambiando la contraseña propia:', error);
    return backTo(PATH, { error: 'Hubo un problema al guardar. Revisá la conexión con la base.' });
  }
};
