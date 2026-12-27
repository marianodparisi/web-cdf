/**
 * Datos de las sedes: fuente única de la ruta dinámica `anexos/[slug].astro`,
 * del menú Visitanos, de contacto, nosotros, ministerios y el sitemap.
 *
 * Todas las sedes tienen dirección y horario reales. Los textos de historia de
 * Rojas y Villa Minetti, y las fotos de Villa Minetti, siguen siendo de
 * ejemplo hasta que la iglesia los pase.
 */
export interface Anexo {
  slug: string;
  name: string;
  subtitle: string;
  heroImage: string;
  /** Hero para celular (vertical). Sin esto, el celular usa `heroImage`. */
  heroImageMobile?: string;
  /** Video en loop y sin sonido para el hero; `heroImage` queda de póster. */
  heroVideo?: string;
  /** Imagen para compartir (WhatsApp, redes). Sin esto, `heroImage`. */
  ogImage?: string;
  /** Foto ancha de la historia. Se usa sólo si la sede no tiene `fotos`. */
  storyImage?: string;
  /**
   * Fotos reales de la sede, en una tira de alto parejo: cada una ocupa ancho
   * según su proporción (`ratio` = ancho / alto). `soloDesktop` la esconde en
   * celular, por ejemplo cuando ya es el hero vertical.
   */
  fotos?: { src: string; alt: string; ratio: number; soloDesktop?: boolean }[];
  storyTitle: string;
  storyParagraphs: string[];
  yearsValue: string;
  yearsLabel: string;
  localValue: string;
  localLabel: string;
  locationTitle: string;
  addressLines: string[];
  meetingsLines: string[];
  ctaTitle: string;
  ctaText: string;
  color: string;
}

export const anexos: Anexo[] = [
  {
    slug: 'palito',
    name: 'Villa Palito',
    subtitle: 'Un espacio donde la vida cotidiana y la esperanza se encuentran para caminar en comunidad.',
    heroImage: '/sedes/palito/reunion.webp',
    heroImageMobile: '/sedes/palito/logo-vertical.webp',
    ogImage: '/sedes/palito/reunion-og.jpg',
    fotos: [
      { src: '/sedes/palito/salon.webp', alt: 'El salón de Villa Palito con las sillas listas para la reunión', ratio: 4 / 3 },
      { src: '/sedes/palito/fachada.webp', alt: 'Cartel de Corazón de Fuego en la fachada de Villa Palito', ratio: 900 / 242 },
      { src: '/sedes/palito/logo.webp', alt: 'Logo de Corazón de Fuego en la pared de la sede', ratio: 4 / 3, soloDesktop: true },
    ],
    storyTitle: 'Una obra que avanza con cercanía y perseverancia.',
    storyParagraphs: ['Villa Palito es una sede que sigue creciendo con pasos firmes, sosteniendo una vida comunitaria simple pero profundamente significativa. Aquí, cada encuentro fortalece vínculos y abre nuevas puertas para servir.', 'La sede se fue consolidando como un espacio de referencia para quienes buscan una iglesia cercana, una palabra oportuna y una comunidad que acompaña con constancia en cada temporada.'],
    yearsValue: '3+',
    yearsLabel: 'Años avanzando',
    localValue: '100%',
    localLabel: 'Presencia barrial',
    locationTitle: 'Una casa abierta para Villa Palito.',
    // Dirección y horario reales (pasados por el usuario, 27/12/2026).
    addressLines: ['Derqui 4205, esquina Terrada', 'Villa Palito, La Matanza, Buenos Aires'],
    meetingsLines: ['Jueves — 19 hs', 'Domingos — 19 hs'],
    ctaTitle: 'Una sede que crece con su gente.',
    ctaText: 'Villa Palito sigue afirmando su identidad con una comunidad servicial, hospitalaria y lista para recibir a quienes desean conectar con Dios y con otros.',
    color: '#b87a3c',
  },
  {
    slug: 'ramos-mejia',
    name: 'Ramos Mejía',
    subtitle: 'Nuestra sede principal, un lugar de encuentro, adoración y formación para toda la familia.',
    heroImage: '/sedes/nosotros1.JPG',
    storyImage: '/sedes/nosotros2.JPG',
    storyTitle: 'Una casa para adorar, crecer y servir juntos.',
    storyParagraphs: ['En Ramos Mejía nos reunimos como familia para buscar a Dios, recibir palabra, adorar y caminar procesos de formación espiritual.', 'Desde esta sede se acompañan ministerios, equipos de servicio, espacios de discipulado y acciones que bendicen a la ciudad y a otras localidades.'],
    yearsValue: 'Casa',
    yearsLabel: 'Sede principal',
    localValue: 'CDF',
    localLabel: 'Familia de fe',
    locationTitle: 'Te esperamos en Ramos Mejía.',
    addressLines: ['Leandro N. Alem 467', 'Ramos Mejía, Buenos Aires'],
    // Los mismos horarios que la sede central muestra en el inicio, el menú y
    // Contacto (pedido del usuario, 27/12/2026).
    meetingsLines: ['Viernes — 20 hs', 'Sábados — 20 hs', 'Domingos — 9:30 y 11 hs', 'Actividades ministeriales durante la semana'],
    ctaTitle: 'Un lugar para encontrarte con Dios.',
    ctaText: 'La Sede Ramos Mejía es una casa abierta para cada persona y familia que quiere crecer en fe, comunidad y servicio.',
    color: '#c5a059',
  },
  {
    slug: 'rojas',
    name: 'Rojas',
    subtitle: 'Un lugar de encuentro y esperanza en el corazón de nuestra ciudad.',
    // Fotos y video reales que pasó el usuario (27/12/2026). El video es una
    // prueba: los primeros 22 s del dron llegando al edificio, sin sonido.
    heroImage: '/sedes/rojas/edificio-poster.webp',
    heroVideo: '/sedes/rojas/edificio.mp4',
    ogImage: '/sedes/rojas/reunion-og.jpg',
    fotos: [
      { src: '/sedes/rojas/reunion.webp', alt: 'Reunión en la sede Rojas, con el predicador al frente', ratio: 16 / 9 },
      { src: '/sedes/rojas/grupal.webp', alt: 'La familia de Rojas alrededor de una mesa compartida', ratio: 4 / 3 },
    ],
    storyTitle: 'Cinco años siendo luz para nuestra ciudad.',
    storyParagraphs: ['Lo que comenzó como un pequeño grupo de vecinos con el deseo de compartir fe y compañerismo, se ha transformado en una comunidad vibrante que late al ritmo de Rojas.', 'A lo largo de estos más de 5 años de crecimiento, hemos visto cómo las pequeñas semillas de bondad se convierten en raíces profundas. Hoy, la Sede Rojas no es solo un edificio, es un faro local que acompaña, sostiene y celebra la vida de cada familia que cruza nuestras puertas.'],
    yearsValue: '5+',
    yearsLabel: 'Años creciendo',
    localValue: '100%',
    localLabel: 'Corazón local',
    locationTitle: 'Te esperamos en el corazón de Rojas.',
    // Dirección y horario reales (pasados por el usuario, 27/12/2026); el resto
    // de los textos y fotos de Rojas todavía es de ejemplo.
    addressLines: ['Presidente Perón 311, esquina Kennedy', 'Rojas, Buenos Aires'],
    meetingsLines: ['Domingos — 18 hs'],
    ctaTitle: 'Una mesa abierta para cada familia.',
    ctaText: 'La Sede Rojas sigue creciendo con una visión sencilla: crear un lugar cercano donde cada persona pueda encontrar fe, comunidad y esperanza.',
    color: '#775a19',
  },
  {
    slug: 'santos-vega',
    name: 'Santos Vega',
    subtitle: 'Un espacio de calma, fe y comunidad para seguir construyendo esperanza en la ciudad.',
    heroImage: '/sedes/santos-vega/predicacion.webp',
    heroImageMobile: '/sedes/santos-vega/alabanza-vertical.webp',
    ogImage: '/sedes/santos-vega/predicacion-og.jpg',
    fotos: [
      { src: '/sedes/santos-vega/banda.webp', alt: 'La banda de Santos Vega en el escenario', ratio: 4 / 3 },
      { src: '/sedes/santos-vega/alabanza.webp', alt: 'Chicos y grandes de pie durante la alabanza en Santos Vega', ratio: 4 / 3 },
      { src: '/sedes/santos-vega/titeres.webp', alt: 'Chicos de Santos Vega con títeres', ratio: 4 / 3 },
      { src: '/sedes/santos-vega/salon.webp', alt: 'El salón de Santos Vega durante una reunión', ratio: 4 / 3, soloDesktop: true },
    ],
    storyTitle: 'Esperanza firme para servir y acompañar.',
    storyParagraphs: ['Santos Vega nació con el deseo de levantar una comunidad cercana, sensible y disponible para acompañar a cada persona en su caminar. Su crecimiento refleja constancia, servicio y una profunda vocación pastoral.', 'Cada reunión fortalece el sentido de pertenencia y abre nuevas oportunidades para compartir la fe en el barrio, creando una identidad serena pero firme que sigue impactando la vida de muchas familias.'],
    yearsValue: '2+',
    yearsLabel: 'Años sirviendo',
    localValue: '100%',
    localLabel: 'Comunidad presente',
    locationTitle: 'Un lugar de paz para Santos Vega.',
    addressLines: ['Av. Juan Manuel de Rosas y Formosa, manzana 17, casa 3', 'Barrio Santos Vega, Lomas del Mirador, La Matanza'],
    meetingsLines: ['Domingos — 19 hs · Reunión general (18 hs en invierno)', 'Martes — 19 hs · Reunión de oración', 'Sábados — 10 hs · Escuela bíblica para niños y adolescentes'],
    ctaTitle: 'Una comunidad que acompaña con calma y verdad.',
    ctaText: 'Santos Vega sigue afirmando una presencia cercana y confiable, siendo un espacio donde la fe se comparte con profundidad, ternura y visión.',
    color: '#7d9aa0',
  },
  {
    slug: 'villa-minetti',
    name: 'Villa Minetti',
    subtitle: 'Una comunidad cercana que abraza la fe, la amistad y el servicio en cada encuentro.',
    heroImage: 'https://lh3.googleusercontent.com/aida-public/AB6AXuB908V11_FIakv8e3l1tLYBeF1KgdFnipoOlkTF4ZFjgUq8rK_M9YlMQOrMeAfguPkfGt5MsHrqbCw1mtQmyugn_5HdLrPOgNM8l9YD7ddMmngIK49UOQP0x-6GjzrrMs7nS7rgHHAzc9mj-gb6f8hy110_5sEeHyRw_Tbj0CWVduSOHLWF3A6a_NM_q_ox89Yc96BN3cTKwByl1tyTZPPqK75l55gpKUMl6AnBripRHTH-KzTd_TOrgv60fIBv9nJEivbWkIOURzA',
    storyImage: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBfUq8CHRcb6ZNX-xKFKh6QvOXKkK7fACA_SPrcINKk5w5yDa460qCtqP76drLxLO5XwI5olAiSXY7_9gPsyvpVI-2IVer2mQhyWUnZg3Tb66GTtnGwZWWXx-_RKV92tT8KmMvjA4KY8cA2FCgU7hlpmWKyOJuW_iFPuOuZjNIKs1DVGT8lRiVQG3jm5AtzZevAatB62YC4Il1SN8wkNpRGzyH0WFkOkPhMAHR5haFSHy51B9z6OY1VJuS3rvXJ5uYMaJbfUuF5vz4',
    storyTitle: 'Una comunidad que crece con constancia y ternura.',
    storyParagraphs: ['En Villa Minetti venimos construyendo un espacio donde la fe se vive de forma sencilla, cercana y real. Cada reunión abre la puerta a nuevas amistades, nuevas historias y nuevas oportunidades para acompañarnos.', 'Con el paso del tiempo, esta sede se convirtió en un punto de referencia para familias, jóvenes y vecinos que buscan una comunidad con raíces profundas, visión clara y una presencia amorosa en la ciudad.'],
    yearsValue: '4+',
    yearsLabel: 'Años sembrando',
    localValue: '100%',
    localLabel: 'Compromiso local',
    locationTitle: 'Un punto de encuentro para Villa Minetti.',
    // Dirección y horario reales, del Instagram de la iglesia (27/12/2026).
    addressLines: ['San Martín 1031', 'Villa Minetti, Santa Fe'],
    meetingsLines: ['Miércoles — 20 hs', 'Sábados — 20 hs', 'Domingos — 20 hs'],
    ctaTitle: 'Fe sencilla, comunidad real.',
    ctaText: 'Villa Minetti sigue creciendo con una identidad cálida y servicial, ofreciendo un espacio donde todos pueden sentirse parte desde el primer día.',
    color: '#8f6b4f',
  },
];
