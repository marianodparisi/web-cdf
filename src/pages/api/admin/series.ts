import type { APIRoute } from 'astro';
import type { SermonSeries } from '../../../data/series';
import { seriesCollection } from '../../../lib/content/collections';
import { UploadError, saveUploadedImage } from '../../../lib/content/uploads';
import { scheduleOrphanSweep } from '../../../lib/content/orphans';
import { backTo, canEdit, getSession } from '../../../lib/admin-guard';
import { HREF_INVALIDO, safeHref } from '../../../lib/safe-url';

const PATH = '/admin/series';

/** El ítem que se quería tocar ya no está en la lista. */
class ItemGone extends Error {}
const GONE = { error: 'Esa serie ya no existe.' };

const readText = (form: FormData, field: string) => String(form.get(field) ?? '').trim();

/** La etiqueta va atada a la posición: la primera es la actual. */
const relabel = (items: SermonSeries[]) =>
  items.map((item, i) => ({ ...item, label: i === 0 ? 'Serie actual' : 'Serie anterior' }));

export const POST: APIRoute = async (context) => {
  const session = getSession(context.locals);
  if (!canEdit(session, 'series')) {
    return backTo('/admin', { error: 'No tenés acceso a las series.' });
  }

  const form = await context.request.formData();
  const action = readText(form, 'accion');

  // Se crea completa desde el formulario de "Agregar una serie". Antes se
  // agregaba un borrador vacío al final de la lista, que quedaba escondido
  // detrás de "Ver todas" y parecía que el botón no hacía nada.
  if (action === 'crear') {
    const title = readText(form, 'title');
    const subtitle = readText(form, 'subtitle');
    const description = readText(form, 'description');
    const href = readText(form, 'href');

    if (!title || !subtitle || !description || !href) {
      return backTo(PATH, { error: 'Faltan datos. Completá nombre, bajada, descripción y link.' });
    }
    if (!safeHref(href)) return backTo(PATH, { error: HREF_INVALIDO });

    let image: string | undefined;
    try {
      const uploaded = form.get('image');
      if (uploaded instanceof File && uploaded.size > 0) image = await saveUploadedImage(uploaded);
    } catch (error) {
      const message = error instanceof UploadError ? error.message : 'No se pudo guardar la imagen.';
      return backTo(PATH, { error: message });
    }

    if (!image) {
      return backTo(PATH, { error: 'Falta la portada de la serie.' });
    }

    const nueva: SermonSeries = { title, subtitle, description, href, image, label: 'Serie anterior' };

    // La nueva va primera (es la más reciente); el orden se ajusta después
    // con las flechas.
    await seriesCollection.update((items) => relabel([nueva, ...items]), session.username);

    return backTo(PATH, { ok: `Se agregó ${title}. Es la primera, la que se ve en el inicio.` });
  }

  const index = Number(readText(form, 'indice'));
  if (!Number.isInteger(index) || index < 0) return backTo(PATH, GONE);

  // Índices validados DENTRO de `update`, contra la lista que se escribe (ver
  // anuncios.ts): dos pedidos simultáneos ya no pueden dejar un `null`.
  const exists = (items: unknown[]) => index < items.length;

  if (action === 'borrar') {
    try {
      await seriesCollection.update((items) => {
        if (!exists(items)) throw new ItemGone();
        return relabel(items.filter((_, itemIndex) => itemIndex !== index));
      }, session.username);
    } catch (error) {
      if (error instanceof ItemGone) return backTo(PATH, GONE);
      throw error;
    }

    scheduleOrphanSweep();
    return backTo(PATH, { ok: 'Se borró.' });
  }

  // Flechas: sube o baja un lugar. La primera es la que se ve en el inicio.
  if (action === 'mover') {
    const target = readText(form, 'direccion') === 'arriba' ? index - 1 : index + 1;
    try {
      await seriesCollection.update((items) => {
        if (!exists(items)) throw new ItemGone();
        if (target < 0 || target >= items.length) return items;
        const next = [...items];
        [next[index], next[target]] = [next[target], next[index]];
        return relabel(next);
      }, session.username);
    } catch (error) {
      if (error instanceof ItemGone) return backTo(PATH, GONE);
      throw error;
    }
    return backTo(PATH, { ok: target === 0 ? 'Listo: ahora es la que se ve en el inicio.' : 'Se cambió el orden.' });
  }

  if (action !== 'guardar') {
    return backTo(PATH, { error: 'No se entendió la acción.' });
  }

  const title = readText(form, 'title');
  const subtitle = readText(form, 'subtitle');
  const description = readText(form, 'description');
  const href = readText(form, 'href');

  if (!title || !subtitle || !description || !href) {
    return backTo(PATH, { error: 'Faltan datos. Todos los campos de texto son obligatorios.' });
  }
  if (!safeHref(href)) return backTo(PATH, { error: HREF_INVALIDO });

  const saveImage = async (field: string) => {
    const uploaded = form.get(field);
    if (!(uploaded instanceof File) || uploaded.size === 0) return undefined;
    return saveUploadedImage(uploaded);
  };

  let image: string | undefined;
  let mobileImage: string | undefined;
  try {
    image = await saveImage('image');
    mobileImage = await saveImage('mobileImage');
  } catch (error) {
    const message = error instanceof UploadError ? error.message : 'No se pudo guardar la imagen.';
    return backTo(PATH, { error: message });
  }

  class MissingCover extends Error {}

  try {
    await seriesCollection.update((items) => {
      if (!exists(items)) throw new ItemGone();

      return items.map((item, itemIndex) => {
        if (itemIndex !== index) return item;

        const cover = image ?? item.image;
        if (!cover) throw new MissingCover();

        const updated: SermonSeries = { ...item, title, subtitle, description, href, image: cover };
        if (mobileImage) updated.mobileImage = mobileImage;
        return updated;
      });
    }, session.username);
  } catch (error) {
    if (error instanceof ItemGone) return backTo(PATH, GONE);
    if (error instanceof MissingCover) return backTo(PATH, { error: 'Falta la portada de la serie.' });
    throw error;
  }

  scheduleOrphanSweep();
  return backTo(PATH, { ok: 'Se guardó. Ya se ve en el inicio.' });
};
