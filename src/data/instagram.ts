/**
 * Última publicación de Instagram de Arde y Kids.
 *
 * Por ahora es CONTENIDO DE MUESTRA, para que la sección no quede vacía
 * mientras se conecta la API (cuentas profesionales + app de Meta, ver
 * PROJECT_MEMORY). Cuando esté conectada, `latestInstagram` va a devolver lo
 * que traiga la API (cacheado y con las fotos guardadas en el servidor) y
 * esto queda sólo como respaldo.
 *
 * Cuentas reales: @cdfarde (Arde) y @cdf.kids (Kids).
 */
export interface IgAccount {
  username: string;
  avatar: string;
  url: string;
}

export interface IgPost {
  type: 'image' | 'video' | 'carousel';
  /** Fotos; en un video, la primera es la portada. */
  media: string[];
  video?: string;
  caption: string;
  date: string;
  permalink: string;
}

type Slug = 'arde' | 'kids';

const muestra: Record<Slug, { account: IgAccount; post: IgPost }> = {
  arde: {
    account: { username: 'cdfarde', avatar: '/ministries/arde/arde.png', url: 'https://www.instagram.com/cdfarde/' },
    post: {
      // Copia de la última publicación real de @cdfarde (pedido del usuario,
      // 27/12/2026), hasta que se conecte la API.
      type: 'image',
      media: ['/ministries/arde/ig-arde-play.webp'],
      caption: '🎲 ¡QUE COMIENCE EL JUEGO!\nHoy tenemos nuestro último encuentro ARDE del año y queremos cerrarlo a lo grande🔥\nUna tarde llena de juegos, desafíos, risas y momentos para compartir juntos\n📅 Sábado 26 de diciembre\n⏰ 18hs 📍Sede Gaona\n¡Nos vemos en ARDE PLAY! 🕹️',
      date: '2026-12-26T15:00:00Z',
      permalink: 'https://www.instagram.com/cdfarde/p/DhaYjqXgjKt/',
    },
  },
  kids: {
    account: { username: 'cdf.kids', avatar: '/ministries/kids/kids.png', url: 'https://www.instagram.com/cdf.kids/' },
    post: {
      // Copia de la última publicación real de @cdf.kids (pedido del usuario,
      // 27/12/2026), hasta que se conecte la API. Es un carrusel: acá va sólo
      // la portada, porque las demás fotos muestran chicos.
      type: 'image',
      media: ['/ministries/kids/ig-resumen-clases.webp'],
      caption: '¡Un sábado en Kids! ☁️\nEntre juegos, risas, actividades y momentos compartidos, disfrutamos de una tarde muy especial ❤️\nLes compartimos un poquito de lo que vivimos este sábado. 🥰\n¡Los esperamos el próximo sábado para seguir compartiendo momentos todos juntos! 🙌🏻',
      date: '2026-12-10T15:00:00Z',
      permalink: 'https://www.instagram.com/cdf.kids/p/DgyLvV8mv4i/',
    },
  },
};

export async function latestInstagram(slug: Slug) {
  return muestra[slug];
}
