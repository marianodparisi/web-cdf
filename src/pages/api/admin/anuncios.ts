import type { APIRoute } from 'astro';
import { announcementsCollection } from '../../../lib/content/collections';
import { UploadError, saveUploadedImage } from '../../../lib/content/uploads';
import { scheduleOrphanSweep } from '../../../lib/content/orphans';
import { backTo, canEdit, getSession } from '../../../lib/admin-guard';
import { readEndDate } from '../../../lib/content/expiry';
import { HREF_INVALIDO, safeHref } from '../../../lib/safe-url';

const PATH = '/admin/anuncios';

/** El ítem que se quería tocar ya no está en la lista. */
class ItemGone extends Error {}

const readText = (form: FormData, field: string) => String(form.get(field) ?? '').trim();

export const POST: APIRoute = async (context) => {
  const session = getSession(context.locals);
  if (!canEdit(session, 'anuncios')) {
    return backTo('/admin', { error: 'No tenés acceso a los anuncios.' });
  }

  const form = await context.request.formData();
  // Sin `accion` es "guardar": así lo mandaban los formularios anteriores.
  const action = readText(form, 'accion') || 'guardar';

  const eyebrow = readText(form, 'eyebrow');
  const title = readText(form, 'title');
  const description = readText(form, 'description');
  const href = readText(form, 'href');
  // Sólo se valida si vino: borrar y reordenar no mandan link.
  if (href && !safeHref(href)) return backTo(PATH, { error: HREF_INVALIDO });
  const endDate = readEndDate(form.get('endDate'));

  const readImage = async () => {
    const uploaded = form.get('image');
    if (!(uploaded instanceof File) || uploaded.size === 0) return undefined;
    return saveUploadedImage(uploaded);
  };

  // Nuevo: va primero, que es lo que se ve antes en el inicio.
  if (action === 'crear') {
    if (!eyebrow || !title || !description || !href) {
      return backTo(PATH, { error: 'Faltan datos. Todos los campos de texto son obligatorios.' });
    }
    let image: string | undefined;
    try {
      image = await readImage();
    } catch (error) {
      const message = error instanceof UploadError ? error.message : 'No se pudo guardar la imagen.';
      return backTo(PATH, { error: message });
    }
    if (!image) return backTo(PATH, { error: 'Falta el flyer o la foto del anuncio.' });

    await announcementsCollection.update(
      (items) => [{ eyebrow, title, description, href, image, alt: title, endDate }, ...items],
      session.username
    );
    return backTo(PATH, { ok: 'Se publicó el anuncio. Ya se ve en el inicio.' });
  }

  const index = Number(readText(form, 'indice'));
  const GONE = { error: 'Ese anuncio ya no existe.' };
  if (!Number.isInteger(index) || index < 0) return backTo(PATH, GONE);

  // El índice se valida DENTRO de `update`, contra la lista que se va a
  // escribir: validarlo antes, con otra lectura, dejaba que dos pedidos
  // simultáneos (borrar y subir el último) guardaran un `null` en el JSON.
  const exists = (items: unknown[]) => index < items.length;

  if (action === 'borrar') {
    try {
      await announcementsCollection.update((items) => {
        if (!exists(items)) throw new ItemGone();
        return items.filter((_, itemIndex) => itemIndex !== index);
      }, session.username);
    } catch (error) {
      if (error instanceof ItemGone) return backTo(PATH, GONE);
      throw error;
    }
    scheduleOrphanSweep();
    return backTo(PATH, { ok: 'Se borró el anuncio.' });
  }

  if (action === 'subir') {
    try {
      await announcementsCollection.update((items) => {
        if (!exists(items)) throw new ItemGone();
        if (index === 0) return items;
        const next = [...items];
        [next[index - 1], next[index]] = [next[index], next[index - 1]];
        return next;
      }, session.username);
    } catch (error) {
      if (error instanceof ItemGone) return backTo(PATH, GONE);
      throw error;
    }
    return backTo(PATH, { ok: 'Se cambió el orden.' });
  }

  if (action !== 'guardar') {
    return backTo(PATH, { error: 'No se entendió la acción.' });
  }

  if (!eyebrow || !title || !description || !href) {
    return backTo(PATH, { error: 'Faltan datos. Todos los campos de texto son obligatorios.' });
  }

  let image: string | undefined;
  const uploaded = form.get('image');
  if (uploaded instanceof File && uploaded.size > 0) {
    try {
      image = await saveUploadedImage(uploaded);
    } catch (error) {
      const message = error instanceof UploadError ? error.message : 'No se pudo guardar la imagen.';
      return backTo(PATH, { error: message });
    }
  }

  try {
    await announcementsCollection.update((items) => {
      if (!exists(items)) throw new ItemGone();
      return items.map((item, itemIndex) =>
        itemIndex === index
          ? { ...item, eyebrow, title, description, href, image: image ?? item.image, alt: title, endDate }
          : item
      );
    }, session.username);
  } catch (error) {
    if (error instanceof ItemGone) return backTo(PATH, GONE);
    throw error;
  }

  scheduleOrphanSweep();
  return backTo(PATH, { ok: 'Se guardó. Ya se ve en el inicio.' });
};
