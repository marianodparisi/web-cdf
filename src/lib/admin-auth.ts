import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import mysql from 'mysql2/promise';
import { readEnv } from './env';

const SESSION_COOKIE = 'cdf_admin_session';
/** En https la cookie lleva `__Host-`: el navegador la exige Secure, sin
 *  Domain y con Path=/, así un subdominio no puede pisarla ni leerla. */
const SECURE_SESSION_COOKIE = '__Host-cdf_admin_session';
const SESSION_MAX_AGE = 60 * 60 * 8;

let pool: mysql.Pool | null = null;
let bootstrapped = false;

export type AdminRole = 'admin' | 'editor';

export interface AdminSession {
  userId: number;
  username: string;
  role: AdminRole;
  sections: string[];
  expiresAt: number;
}

type AdminUserRow = {
  id: number;
  username: string;
  email: string | null;
  password_hash: string;
  role: AdminRole;
  session_version?: number;
};

/** Lo que firma la cookie. */
interface SessionPayload {
  /** id del usuario, no el nombre: si se borra una cuenta y se crea otra con
   *  el mismo nombre, la cookie vieja no le sirve a la nueva. */
  uid: number;
  /** Se compara con `admin_users.session_version`. Subirla corta todas las
   *  sesiones abiertas de esa persona. */
  v: number;
  /** Sitio para el que se emitió (host de SITE_URL): una cookie de dev no
   *  sirve en www aunque compartan AUTH_SECRET. */
  aud: string;
  exp: number;
}

/** mysql2 devuelve DATETIME como `Date`, pero según el driver puede venir string. */
const toDate = (value: unknown): Date | null => {
  if (value instanceof Date) return value;
  if (typeof value === 'string') {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
};

const requiredEnv = (name: string) => {
  const value = readEnv(name);
  if (!value) throw new Error(`Missing required env var: ${name}`);
  return value;
};

const getPool = () => {
  if (!pool) {
    pool = mysql.createPool({
      host: requiredEnv('MYSQL_HOST'),
      port: Number(readEnv('MYSQL_PORT') || '3306'),
      database: requiredEnv('MYSQL_DATABASE'),
      user: requiredEnv('MYSQL_USER'),
      password: requiredEnv('MYSQL_PASSWORD'),
      waitForConnections: true,
      connectionLimit: 10,
    });
  }

  return pool;
};

/**
 * Sin fallback a propósito. Antes caía a una constante escrita en el código:
 * con esa cadena, que está publicada en el repo, cualquiera puede firmarse una
 * cookie de sesión válida para el usuario que quiera y entrar como admin sin
 * contraseña. Si falta la variable el panel no arranca, que es preferible a que
 * arranque abierto. El sitio público no se ve afectado: el middleware sólo
 * llega acá en /admin y /api/admin.
 */
const getSessionSecret = () => requiredEnv('AUTH_SECRET');

const createSessionSignature = (payload: string) =>
  crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('hex');

const encodeSession = (payload: Omit<SessionPayload, 'exp'>) => {
  const body = Buffer.from(
    JSON.stringify({ ...payload, exp: Date.now() + SESSION_MAX_AGE * 1000 })
  ).toString('base64url');

  return `${body}.${createSessionSignature(body)}`;
};

/** Comparación en tiempo constante: `!==` corta en el primer carácter distinto
 *  y deja medir cuánto de la firma se acertó. */
const signatureMatches = (payload: string, signature: string) => {
  const expected = Buffer.from(createSessionSignature(payload), 'hex');
  const received = Buffer.from(signature, 'hex');
  return expected.length === received.length && crypto.timingSafeEqual(expected, received);
};

/**
 * La cookie solo dice quién sos, para qué sitio y hasta cuándo. El rol y las
 * secciones NO van acá: se leen de MySQL en cada request del panel, así
 * sacarle el acceso a alguien tiene efecto al instante.
 */
const decodeSession = (value: string | undefined, audience: string): SessionPayload | null => {
  if (!value) return null;

  const [payload, signature] = value.split('.');
  if (!payload || !signature || !/^[0-9a-f]+$/.test(signature)) return null;
  if (!signatureMatches(payload, signature)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as SessionPayload;

    if (!Number.isInteger(parsed.uid) || !Number.isInteger(parsed.v)) return null;
    if (parsed.aud !== audience || !(parsed.exp > Date.now())) return null;
    return parsed;
  } catch {
    return null;
  }
};

/** MySQL no tiene `ADD COLUMN IF NOT EXISTS`, así que se pregunta primero. */
const hasColumn = async (db: mysql.Pool, table: string, column: string) => {
  const [rows] = await db.execute<mysql.RowDataPacket[]>(
    `SELECT 1 FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
    [table, column]
  );

  return rows.length > 0;
};

export const ensureAdminSchema = async () => {
  if (bootstrapped) return;

  const db = getPool();

  await db.execute(`
    CREATE TABLE IF NOT EXISTS admin_users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      username VARCHAR(191) NOT NULL UNIQUE,
      email VARCHAR(191) NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  if (!(await hasColumn(db, 'admin_users', 'role'))) {
    await db.execute(
      `ALTER TABLE admin_users ADD COLUMN role VARCHAR(16) NOT NULL DEFAULT 'editor'`
    );
  }

  // Para saber si una cuenta se usó alguna vez. Un admin puede crear diez
  // accesos y no tener forma de ver cuáles quedaron sin estrenar.
  if (!(await hasColumn(db, 'admin_users', 'last_login_at'))) {
    await db.execute(`ALTER TABLE admin_users ADD COLUMN last_login_at DATETIME NULL`);
  }

  // Versión de sesión: subirla invalida todas las cookies emitidas antes.
  if (!(await hasColumn(db, 'admin_users', 'session_version'))) {
    await db.execute(
      `ALTER TABLE admin_users ADD COLUMN session_version INT NOT NULL DEFAULT 0`
    );
  }

  // Qué puede tocar cada editor. Un admin no necesita filas acá: llega a todo.
  await db.execute(`
    CREATE TABLE IF NOT EXISTS user_sections (
      user_id INT NOT NULL,
      section_key VARCHAR(64) NOT NULL,
      PRIMARY KEY (user_id, section_key),
      CONSTRAINT fk_user_sections_user FOREIGN KEY (user_id)
        REFERENCES admin_users (id) ON DELETE CASCADE
    )
  `);

  const adminUsername = readEnv('ADMIN_USERNAME');
  const adminEmail = readEnv('ADMIN_EMAIL') || null;
  const adminPassword = readEnv('ADMIN_PASSWORD');

  if (adminUsername && adminPassword) {
    const [rows] = await db.execute<mysql.RowDataPacket[]>(
      'SELECT id FROM admin_users WHERE username = ? LIMIT 1',
      [adminUsername]
    );

    if (rows.length === 0) {
      const passwordHash = await bcrypt.hash(adminPassword, 10);
      await db.execute(
        `INSERT INTO admin_users (username, email, password_hash, role) VALUES (?, ?, ?, 'admin')`,
        [adminUsername, adminEmail, passwordHash]
      );
    }
  }

  // Las cuentas que ya existían antes de que hubiera roles quedaron en
  // 'editor' por el DEFAULT del ALTER, y sin secciones no pueden hacer nada.
  // Si no quedó ningún admin, se promueve al usuario del entorno: de lo
  // contrario el panel arranca sin nadie que pueda repartir accesos.
  const [adminCount] = await db.execute<mysql.RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM admin_users WHERE role = 'admin'`
  );

  if (Number(adminCount[0]?.total ?? 0) === 0 && adminUsername) {
    const [promoted] = await db.execute<mysql.ResultSetHeader>(
      `UPDATE admin_users SET role = 'admin' WHERE username = ?`,
      [adminUsername]
    );

    if (promoted.affectedRows > 0) {
      console.log(`[admin] ${adminUsername} quedó como administrador.`);
    }
  }

  bootstrapped = true;
};

const readSections = async (db: mysql.Pool, userId: number) => {
  const [rows] = await db.execute<mysql.RowDataPacket[]>(
    'SELECT section_key FROM user_sections WHERE user_id = ?',
    [userId]
  );

  return rows.map((row) => String(row.section_key));
};

const USER_COLUMNS = 'id, username, email, password_hash, role, session_version';

/** Busca por usuario o por email, que son las dos formas de entrar. */
const findAdminUser = async (identifier: string) => {
  await ensureAdminSchema();

  const [rows] = await getPool().execute<mysql.RowDataPacket[] & AdminUserRow[]>(
    `SELECT ${USER_COLUMNS} FROM admin_users WHERE username = ? OR email = ? LIMIT 1`,
    [identifier, identifier]
  );

  return rows[0] ?? null;
};

const findAdminUserById = async (id: number) => {
  await ensureAdminSchema();

  const [rows] = await getPool().execute<mysql.RowDataPacket[] & AdminUserRow[]>(
    `SELECT ${USER_COLUMNS} FROM admin_users WHERE id = ? LIMIT 1`,
    [id]
  );

  return rows[0] ?? null;
};

/**
 * Hash de relleno para cuando el usuario no existe: bcrypt tarda lo mismo y
 * no se puede averiguar qué cuentas existen midiendo el tiempo de respuesta.
 */
let dummyHash: Promise<string> | null = null;
const getDummyHash = () => (dummyHash ??= bcrypt.hash(crypto.randomBytes(16).toString('hex'), 10));

export const authenticateAdmin = async (identifier: string, password: string) => {
  const user = await findAdminUser(identifier);
  if (!user) {
    await bcrypt.compare(password, await getDummyHash());
    return null;
  }

  const matches = await bcrypt.compare(password, user.password_hash);
  if (!matches) return null;

  // Dato de gestión, no parte de la autenticación: si falla, el login sigue.
  try {
    await getPool().execute('UPDATE admin_users SET last_login_at = NOW() WHERE id = ?', [user.id]);
  } catch (error) {
    console.error('[admin] no se pudo registrar el último ingreso:', error);
  }

  return {
    id: user.id,
    username: user.username,
    email: user.email,
    role: user.role === 'admin' ? ('admin' as const) : ('editor' as const),
    sessionVersion: Number(user.session_version ?? 0),
  };
};

/** Corta todas las sesiones abiertas de una persona. */
export const revokeSessions = async (userId: number) => {
  await ensureAdminSchema();
  await getPool().execute(
    'UPDATE admin_users SET session_version = session_version + 1 WHERE id = ?',
    [userId]
  );
};

/**
 * Cambio de contraseña hecho por la propia persona. Pide la actual a propósito:
 * la cookie sola no alcanza, porque una sesión olvidada abierta en un teléfono
 * ajeno no tiene que poder quedarse con la cuenta.
 */
export const changeOwnPassword = async (
  userId: number,
  currentPassword: string,
  newPassword: string
) => {
  const user = await findAdminUserById(userId);
  if (!user) return { result: 'not-found' as const };

  const matches = await bcrypt.compare(currentPassword, user.password_hash);
  if (!matches) return { result: 'wrong-password' as const };

  const passwordHash = await bcrypt.hash(newPassword, 10);
  // Cambiar la contraseña corta las demás sesiones (un teléfono olvidado, por
  // ejemplo). Quien la cambió recibe una cookie nueva con la versión nueva.
  await getPool().execute(
    'UPDATE admin_users SET password_hash = ?, session_version = session_version + 1 WHERE id = ?',
    [passwordHash, user.id]
  );

  return { result: 'ok' as const, sessionVersion: Number(user.session_version ?? 0) + 1 };
};

export interface AdminUser {
  id: number;
  username: string;
  email: string | null;
  role: AdminRole;
  sections: string[];
  /** `null` significa que la cuenta se creó y nunca se usó. */
  lastLoginAt: Date | null;
}

export const listAdminUsers = async (): Promise<AdminUser[]> => {
  await ensureAdminSchema();

  const db = getPool();
  const [users] = await db.execute<mysql.RowDataPacket[]>(
    'SELECT id, username, email, role, last_login_at FROM admin_users ORDER BY username'
  );
  const [sections] = await db.execute<mysql.RowDataPacket[]>(
    'SELECT user_id, section_key FROM user_sections'
  );

  return users.map((user) => ({
    id: Number(user.id),
    username: String(user.username),
    email: user.email ? String(user.email) : null,
    role: user.role === 'admin' ? 'admin' : 'editor',
    sections: sections
      .filter((section) => Number(section.user_id) === Number(user.id))
      .map((section) => String(section.section_key)),
    lastLoginAt: toDate(user.last_login_at),
  }));
};

export const createAdminUser = async (input: {
  username: string;
  email: string | null;
  password: string;
  role: AdminRole;
  sections: string[];
}) => {
  await ensureAdminSchema();

  const db = getPool();
  const passwordHash = await bcrypt.hash(input.password, 10);

  const [result] = await db.execute<mysql.ResultSetHeader>(
    'INSERT INTO admin_users (username, email, password_hash, role) VALUES (?, ?, ?, ?)',
    [input.username, input.email, passwordHash, input.role]
  );

  await replaceUserSections(result.insertId, input.sections);
  return result.insertId;
};

type Executor = Pick<mysql.Pool, 'execute'>;

export const replaceUserSections = async (
  userId: number,
  sections: string[],
  db: Executor = getPool()
) => {
  await db.execute('DELETE FROM user_sections WHERE user_id = ?', [userId]);

  for (const section of sections) {
    await db.execute(
      'INSERT INTO user_sections (user_id, section_key) VALUES (?, ?)',
      [userId, section]
    );
  }
};

/** Se lanza cuando un cambio dejaría el panel sin ningún administrador. */
export class LastAdminError extends Error {}

/**
 * Corre `fn` en una transacción que tiene tomadas las filas de todos los
 * admins (`FOR UPDATE`). Si dos admins se bajan a editor (o se borran) a la
 * vez, el segundo espera a que termine el primero y recién ahí cuenta, así
 * que ve el resultado real y no puede dejar el panel sin administradores.
 * Contar fuera de la transacción, como antes, dejaba pasar a los dos.
 */
const withAdminsLocked = async <T>(
  fn: (conn: mysql.PoolConnection, adminIds: number[]) => Promise<T>
) => {
  const conn = await getPool().getConnection();

  try {
    await conn.beginTransaction();
    const [rows] = await conn.execute<mysql.RowDataPacket[]>(
      `SELECT id FROM admin_users WHERE role = 'admin' ORDER BY id FOR UPDATE`
    );
    const result = await fn(conn, rows.map((row) => Number(row.id)));
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback().catch(() => {});
    throw error;
  } finally {
    conn.release();
  }
};

export const updateAdminUser = async (
  userId: number,
  input: { role: AdminRole; sections: string[]; password?: string }
) => {
  await ensureAdminSchema();

  // bcrypt tarda: se calcula antes de tomar el lock para no frenar a nadie.
  const passwordHash = input.password ? await bcrypt.hash(input.password, 10) : null;

  await withAdminsLocked(async (conn, adminIds) => {
    const [rows] = await conn.execute<mysql.RowDataPacket[]>(
      'SELECT role FROM admin_users WHERE id = ? LIMIT 1 FOR UPDATE',
      [userId]
    );
    if (!rows[0]) return;

    const wasAdmin = rows[0].role === 'admin';
    const roleChanged = rows[0].role !== input.role;

    // Sin esto, un admin puede bajarse a editor sin querer y dejar el panel
    // sin nadie que pueda gestionar accesos.
    if (wasAdmin && input.role !== 'admin' && adminIds.filter((id) => id !== userId).length === 0) {
      throw new LastAdminError('Es el único administrador.');
    }

    await conn.execute('UPDATE admin_users SET role = ? WHERE id = ?', [input.role, userId]);

    if (passwordHash) {
      await conn.execute('UPDATE admin_users SET password_hash = ? WHERE id = ?', [passwordHash, userId]);
    }

    // Un reseteo de contraseña o un cambio de rol cortan las sesiones abiertas:
    // si la contraseña se filtró, la sesión de quien la usó también se cae.
    if (passwordHash || roleChanged) {
      await conn.execute(
        'UPDATE admin_users SET session_version = session_version + 1 WHERE id = ?',
        [userId]
      );
    }

    // Las secciones se guardan también para un admin, aunque no las use: llega
    // a todo igual (`loadAdminSession` le devuelve `[]`). Antes se borraban, y
    // si más adelante volvía a editor reaparecía sin ningún acceso y sin
    // registro de lo que tenía asignado.
    await replaceUserSections(userId, input.sections, conn);
  });
};

export const deleteAdminUser = async (userId: number) => {
  await ensureAdminSchema();

  await withAdminsLocked(async (conn, adminIds) => {
    if (adminIds.includes(userId) && adminIds.length <= 1) {
      throw new LastAdminError('Es el único administrador.');
    }

    await conn.execute('DELETE FROM admin_users WHERE id = ?', [userId]);
  });
};

/** Cuántos admins quedan. Sirve para no borrar al último y quedar afuera. */
export const countAdmins = async () => {
  await ensureAdminSchema();

  const [rows] = await getPool().execute<mysql.RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM admin_users WHERE role = 'admin'`
  );

  return Number(rows[0]?.total ?? 0);
};

/** Nombre de la cookie según el pedido: `__Host-` sólo existe en https. */
export const getAdminSessionCookie = (url: URL) =>
  url.protocol === 'https:' ? SECURE_SESSION_COOKIE : SESSION_COOKIE;

export const ADMIN_SESSION_MAX_AGE = SESSION_MAX_AGE;

export const createAdminSessionValue = (
  user: { id: number; sessionVersion: number },
  audience: string
) => encodeSession({ uid: user.id, v: user.sessionVersion, aud: audience });

/** Chequeo barato de firma, sitio y vencimiento. No dice nada de permisos. */
export const verifyAdminSessionValue = (value: string | undefined, audience: string) =>
  decodeSession(value, audience);

/**
 * Sesión completa para las rutas del panel: valida la cookie y trae rol y
 * secciones de la base. Devuelve null si el usuario ya no existe o si sus
 * sesiones se revocaron (cerró sesión, cambió la contraseña, le cambiaron el rol).
 */
export const loadAdminSession = async (
  value: string | undefined,
  audience: string
): Promise<AdminSession | null> => {
  const decoded = decodeSession(value, audience);
  if (!decoded) return null;

  try {
    const user = await findAdminUserById(decoded.uid);
    if (!user || Number(user.session_version ?? 0) !== decoded.v) return null;

    const role = user.role === 'admin' ? ('admin' as const) : ('editor' as const);

    return {
      userId: user.id,
      username: user.username,
      role,
      sections: role === 'admin' ? [] : await readSections(getPool(), user.id),
      expiresAt: decoded.exp,
    };
  } catch (error) {
    // Si MySQL no responde no se puede saber qué permisos tiene: se cierra.
    console.error('[admin] no se pudieron cargar los permisos de la sesión:', error);
    return null;
  }
};
