/**
 * Límite de intentos de login, en memoria del proceso (Hostinger corre uno
 * solo). Cuenta fallos por IP y por cuenta en una ventana de 15 minutos: al
 * pasar el límite se rechaza sin consultar la base ni bcrypt.
 *
 * Un reinicio del servidor vacía los contadores, lo cual está bien: sólo
 * tiene que frenar a quien prueba contraseñas en serie.
 */
const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_IP = 20;
const MAX_PER_ACCOUNT = 8;

type Entry = { count: number; resetAt: number };
const failures = new Map<string, Entry>();

const current = (key: string, now: number) => {
  const entry = failures.get(key);
  if (!entry || entry.resetAt <= now) return 0;
  return entry.count;
};

const bump = (key: string, now: number) => {
  const entry = failures.get(key);
  if (!entry || entry.resetAt <= now) {
    failures.set(key, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    entry.count += 1;
  }
};

const keys = (ip: string, identifier: string) => ({
  ip: `ip:${ip}`,
  account: `acct:${identifier.trim().toLowerCase()}`,
});

export const isLoginBlocked = (ip: string, identifier: string) => {
  const now = Date.now();
  const k = keys(ip, identifier);
  return current(k.ip, now) >= MAX_PER_IP || current(k.account, now) >= MAX_PER_ACCOUNT;
};

export const recordLoginFailure = (ip: string, identifier: string) => {
  const now = Date.now();
  const k = keys(ip, identifier);
  bump(k.ip, now);
  bump(k.account, now);

  // Limpieza para que el mapa no crezca sin fin con intentos viejos.
  if (failures.size > 5000) {
    for (const [key, entry] of failures) if (entry.resetAt <= now) failures.delete(key);
  }
};

/** Un login correcto limpia el contador de la cuenta (no el de la IP). */
export const recordLoginSuccess = (identifier: string) => {
  failures.delete(keys('', identifier).account);
};

/** IP del cliente. Detrás del proxy de Hostinger viene en X-Forwarded-For. */
export const clientIp = (request: Request, fallback?: string) =>
  request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || fallback || 'desconocida';
