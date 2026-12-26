export interface Mission {
  slug: string;
  /**
   * Clave del lugar en `coordenadas` (mapa.ts). Sólo hace falta cuando
   * se repite un destino: `{ slug: 'salta-2026', lugar: 'salta', ... }`.
   */
  lugar?: string;
  place: string;
  country: string;
  stage: 'Proxima' | 'Realizada';
  startDate: string;
  image: string;
  video?: string;
  /**
   * Fotos reales de la salida, en una tira de alto parejo: cada una ocupa
   * ancho según su proporción (`ratio` = ancho / alto).
   */
  fotos?: { src: string; alt: string; ratio: number }[];
  summary: string;
  focus: string;
}

export const missions: Mission[] = [
  {
    slug: 'mozambique',
    place: 'Mozambique',
    country: 'África',
    stage: 'Proxima',
    startDate: '2025-10-01',
    image: '/missions/mozambique/poster.webp',
    video: '/missions/mozambique-compressed.mp4',
    fotos: [
      { src: '/missions/mozambique/predicacion.webp', alt: 'Predicación bajo un techo de caña en Mozambique, con chicos y grandes sentados', ratio: 4 / 3 },
      { src: '/missions/mozambique/equipo.webp', alt: 'Equipo con guardapolvos blancos en un salón de Mozambique', ratio: 3 / 4 },
      { src: '/missions/mozambique/grupo.webp', alt: 'Grupo reunido en un salón de Mozambique', ratio: 4 / 3 },
    ],
    summary:
      'Salida misionera para compartir el evangelio, servir a comunidades locales y fortalecer el trabajo pastoral junto a iglesias que ya están sembrando fe, esperanza y acompañamiento en la región.',
    focus: 'Evangelismo y acompañamiento pastoral',
  },
  {
    slug: 'salta',
    place: 'Salta',
    country: 'Argentina',
    stage: 'Realizada',
    startDate: '2025-10-15',
    image:
      'https://lh3.googleusercontent.com/aida-public/AB6AXuDeBRG3ZZOh247H-gEOZFvzjIHB4Lw5aCuXHgEA0N-6qAJ5PRGNQ7b852erovJwkMMLFTJQ1s4QZFGiRpsyop_fzpXLMobVSw5oYv2W6UU1OfPh8sIBusDjfyQjzpSwteKc65fb8OeFkcl30S3LCrMQBGmcNvd57kBzbwTfAaoHZwYxfi3bcZF0f57kUhfmKRCResG6crO7M0tP5LHSKEI_Aul3yIc3mjPEerL9YkX72F-szmtElrRwnaSZlmAjZ97l0-q0NHwm9Pg',
    summary: 'Jornadas de predicación, discipulado y trabajo en equipo con congregaciones de la región.',
    focus: 'Discipulado y alcance regional',
  },
];
