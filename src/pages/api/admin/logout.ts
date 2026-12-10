import type { APIRoute } from 'astro';
import {
  getAdminSessionCookie,
  revokeSessions,
  verifyAdminSessionValue,
} from '../../../lib/admin-auth';
import { sessionAudience } from '../../../lib/site';

/**
 * Sólo POST: con GET, cualquier sitio podía desloguearte con un <img>.
 * Además de borrar la cookie sube la versión de sesión, así una copia de la
 * cookie (otro dispositivo, una robada) deja de servir.
 */
export const POST: APIRoute = async ({ cookies, url, redirect, request }) => {
  const name = getAdminSessionCookie(url);
  const decoded = verifyAdminSessionValue(cookies.get(name)?.value, sessionAudience(url));

  if (decoded) {
    try {
      await revokeSessions(decoded.uid);
    } catch (error) {
      console.error('[admin] no se pudieron revocar las sesiones al salir:', error);
    }
  }

  cookies.delete(name, { path: '/' });

  // El botón del panel es un formulario: vuelve al login. Un fetch recibe JSON.
  if ((request.headers.get('accept') ?? '').includes('application/json')) {
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  return redirect('/admin/login', 303);
};

export const GET: APIRoute = ({ redirect }) => redirect('/admin');
