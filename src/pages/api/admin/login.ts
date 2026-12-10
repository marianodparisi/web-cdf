import type { APIRoute } from 'astro';
import {
  ADMIN_SESSION_MAX_AGE,
  authenticateAdmin,
  createAdminSessionValue,
  getAdminSessionCookie,
} from '../../../lib/admin-auth';
import { sessionAudience } from '../../../lib/site';
import {
  clientIp,
  isLoginBlocked,
  recordLoginFailure,
  recordLoginSuccess,
} from '../../../lib/login-throttle';

export const POST: APIRoute = async ({ request, cookies, redirect, url, clientAddress }) => {
  let ip = 'desconocida';
  try {
    ip = clientIp(request, clientAddress);
  } catch {
    // clientAddress no está disponible en todos los entornos.
  }

  try {
    const formData = await request.formData();
    const identifier = String(formData.get('identifier') || '').trim();
    const password = String(formData.get('password') || '');

    if (!identifier || !password) {
      return redirect('/admin/login?error=1');
    }

    if (isLoginBlocked(ip, identifier)) {
      return redirect('/admin/login?error=bloqueado');
    }

    const user = await authenticateAdmin(identifier, password);
    if (!user) {
      recordLoginFailure(ip, identifier);
      return redirect('/admin/login?error=1');
    }

    recordLoginSuccess(identifier);

    cookies.set(getAdminSessionCookie(url), createAdminSessionValue(user, sessionAudience(url)), {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: url.protocol === 'https:',
      maxAge: ADMIN_SESSION_MAX_AGE,
    });

    return redirect('/admin');
  } catch (error) {
    // El detalle (variables, base caída, credenciales de MySQL) va sólo al log
    // del servidor: quien no inició sesión no tiene por qué verlo.
    console.error('Admin login error:', error);
    return redirect('/admin/login?error=server');
  }
};
