/**
 * Límite de envíos de los formularios públicos, por IP y en memoria del
 * proceso (como `login-throttle.ts`: Hostinger corre uno solo y un reinicio
 * vacía los contadores, lo cual está bien).
 *
 * Una persona manda uno o dos; el límite sólo frena a quien llena la bandeja
 * de info@ en serie.
 */
const WINDOW_MS = 30 * 60 * 1000;
const MAX_PER_IP = 5;

type Entry = { count: number; resetAt: number };
const sends = new Map<string, Entry>();

/** Cuenta el intento y dice si todavía está dentro del límite. */
export const allowFormSend = (ip: string) => {
  const now = Date.now();
  const entry = sends.get(ip);

  if (!entry || entry.resetAt <= now) {
    sends.set(ip, { count: 1, resetAt: now + WINDOW_MS });
  } else if (entry.count >= MAX_PER_IP) {
    return false;
  } else {
    entry.count += 1;
  }

  if (sends.size > 5000) {
    for (const [key, value] of sends) if (value.resetAt <= now) sends.delete(key);
  }
  return true;
};
