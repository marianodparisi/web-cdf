import crypto from 'node:crypto';
import { defineMiddleware } from 'astro/middleware';
import { getAdminSessionCookie, loadAdminSession } from './lib/admin-auth';
import { allowedFormHosts, sessionAudience } from './lib/site';

const isProtectedAdminPath = (pathname: string) =>
  pathname.startsWith('/admin') && pathname !== '/admin/login';

/** Las rutas que guardan contenido responden JSON, así que un 401 es más útil
 *  que un redirect: el formulario puede mostrar el error sin perder lo escrito. */
const isProtectedAdminApiPath = (pathname: string) =>
  pathname.startsWith('/api/admin') && !pathname.startsWith('/api/admin/login');

/** En `astro dev` Vite inyecta sus propios scripts y websockets: sin CSP. */
const isDev = process.env.NODE_ENV === 'development';

/**
 * Content-Security-Policy. Los scripts sólo pueden venir del propio sitio o
 * ser los bloques inline que Astro generó para esta página (se agregan por
 * hash en `withSecurityHeaders`). Eso deja afuera `javascript:` en links e
 * iframes, atributos `onclick` y scripts inyectados: los dos XSS de la
 * auditoría quedan bloqueados aunque se colara un valor malo.
 *
 * Estilos con 'unsafe-inline': el sitio usa `style="--variable: …"` en muchos
 * lugares y un estilo inyectado no ejecuta código.
 */
const cspFor = (scriptHashes: string[]) =>
  [
    "default-src 'self'",
    `script-src 'self' ${scriptHashes.map((hash) => `'${hash}'`).join(' ')}`.trim(),
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: https:",
    "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://www.google.com",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ].join('; ');

const INLINE_SCRIPT = /<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;

const withSecurityHeaders = async (response: Response, url: URL) => {
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (url.protocol === 'https:') {
    headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  const isHtml = (headers.get('content-type') ?? '').includes('text/html');
  if (isDev || !isHtml || !response.body) {
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }

  const html = await response.text();
  const hashes = [...html.matchAll(INLINE_SCRIPT)].map(
    ([, body]) => `sha256-${crypto.createHash('sha256').update(body).digest('base64')}`
  );
  headers.set('Content-Security-Policy', cspFor([...new Set(hashes)]));
  headers.delete('content-length');

  return new Response(html, { status: response.status, statusText: response.statusText, headers });
};

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname } = context.url;

  // Formularios del panel y formularios públicos (/api/formulario): sólo se
  // aceptan si vienen de un dominio de la iglesia (login incluido). Reemplaza
  // al checkOrigin de Astro, que detrás del proxy de Hostinger rompía el login
  // (ver astro.config.mjs). Sin cabecera Origin se deja pasar: la cookie
  // SameSite=Lax ya no viaja desde otros sitios. `Origin: null` (iframe
  // sandbox, data:) se rechaza.
  if (
    context.request.method === 'POST' &&
    (pathname.startsWith('/api/admin') || pathname === '/api/formulario')
  ) {
    const origin = context.request.headers.get('origin');
    if (origin) {
      let host = '';
      try {
        host = origin === 'null' ? '' : new URL(origin).hostname;
      } catch {
        host = '';
      }
      if (!allowedFormHosts(context.url).includes(host)) {
        return new Response('Origen no permitido', { status: 403 });
      }
    }
  }

  const needsSession =
    (isProtectedAdminPath(pathname) || isProtectedAdminApiPath(pathname)) &&
    // El logout tiene que funcionar aunque la sesión ya no sea válida.
    pathname !== '/api/admin/logout';

  if (!needsSession) {
    return withSecurityHeaders(await next(), context.url);
  }

  const sessionCookie = context.cookies.get(getAdminSessionCookie(context.url))?.value;
  const session = await loadAdminSession(sessionCookie, sessionAudience(context.url));

  if (!session) {
    if (isProtectedAdminApiPath(pathname)) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return context.redirect('/admin/login');
  }

  context.locals.adminSession = session;
  return withSecurityHeaders(await next(), context.url);
});
