import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { getUploadsDir } from './store';

const MAX_INPUT_BYTES = 20 * 1024 * 1024;

/** Ancho suficiente para los heroes del sitio sin dejar archivos enormes. */
const MAX_WIDTH = 1600;

/**
 * Tope de píxeles al decodificar. Un PNG de pocos KB puede declarar 30.000 ×
 * 30.000 y pedir gigas de memoria al abrirlo. 50 MP cubre las cámaras de 48 MP
 * de los celulares actuales.
 */
const MAX_INPUT_PIXELS = 50_000_000;

/**
 * Formatos que sharp decodifica y que tiene sentido subir como foto. sharp
 * informa AVIF como 'heif'; un HEIC de iPhone también pasa este filtro, pero
 * si sharp no trae el decodificador falla al procesarlo y se avisa.
 */
const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'avif', 'heif']);

export class UploadError extends Error {}

/**
 * Procesa una imagen subida desde el panel y devuelve su ruta pública.
 *
 * Las fotos llegan de celulares: 4-6 MB y a veces acostadas. `rotate()` va
 * primero para aplicar la orientación del EXIF, porque si no la imagen se
 * guarda girada. Al reescribirla en WebP también se descartan los metadatos,
 * que en fotos de campamentos suelen traer coordenadas GPS.
 *
 * El original no se conserva: es lo que haría explotar el disco.
 */
export const saveUploadedImage = async (file: File): Promise<string> => {
  if (file.size > MAX_INPUT_BYTES) {
    throw new UploadError('La imagen es demasiado grande. El máximo es 20 MB.');
  }

  const input = Buffer.from(await file.arrayBuffer());

  // El tipo que manda el navegador (`file.type`) lo elige el cliente y no
  // prueba nada. Se mira el contenido real: formato y tamaño en píxeles.
  let format: string | undefined;
  let width = 0;
  let height = 0;
  try {
    const metadata = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
    format = metadata.format;
    width = metadata.width ?? 0;
    height = metadata.height ?? 0;
  } catch {
    throw new UploadError('El archivo tiene que ser una imagen (JPG, PNG, WebP, GIF o AVIF).');
  }

  if (!format || !ALLOWED_FORMATS.has(format) || !width || !height) {
    throw new UploadError('El archivo tiene que ser una imagen (JPG, PNG, WebP, GIF o AVIF).');
  }

  if (width * height > MAX_INPUT_PIXELS) {
    throw new UploadError('La imagen tiene demasiados píxeles. Probá con una foto de menos de 50 MP.');
  }

  let output: Buffer;
  try {
    output = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .resize({ width: MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    throw new UploadError('No se pudo procesar la imagen. Probá con otro archivo.');
  }

  // El nombre sale del contenido: subir dos veces la misma foto no duplica el
  // archivo, y permite cachear para siempre porque el nombre nunca se reusa.
  const hash = crypto.createHash('sha256').update(output).digest('hex').slice(0, 16);
  const now = new Date();
  const folder = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}`;
  const relativePath = `${folder}/${hash}.webp`;
  const target = path.join(getUploadsDir(), relativePath);

  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, output);

  return `/uploads/${relativePath}`;
};

const isInside = (dir: string, target: string) => {
  const prefix = dir.endsWith(path.sep) ? dir : dir + path.sep;
  return target.startsWith(prefix);
};

/**
 * Resuelve una ruta pedida a la ruta real dentro del directorio de subidas.
 * Devuelve null si se escapa del directorio (`..`, rutas absolutas, symlinks)
 * o si no es un archivo común.
 *
 * El chequeo de texto solo frena `..` y rutas absolutas. Un symlink dentro de
 * uploads que apunte afuera (a `.env`, por ejemplo) lo pasa, así que además se
 * compara la ruta real (`realpath`) del archivo contra la real del directorio.
 */
export const resolveUploadPath = async (requestedPath: string) => {
  const uploadsDir = getUploadsDir();
  const resolved = path.resolve(uploadsDir, requestedPath);
  if (!isInside(uploadsDir, resolved)) return null;

  try {
    const [realDir, realFile] = await Promise.all([fs.realpath(uploadsDir), fs.realpath(resolved)]);
    if (!isInside(realDir, realFile)) return null;

    const stat = await fs.stat(realFile);
    return stat.isFile() ? realFile : null;
  } catch {
    // No existe (o no se puede leer): para quien pide es lo mismo que un 404.
    return null;
  }
};
