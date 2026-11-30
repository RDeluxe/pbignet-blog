import { glob } from 'astro/loaders'
import { defineCollection, z } from 'astro:content'

/**
 * La recipe de cover, keyée à l'image (cf. HeroPopColor et PIPELINE §4.6b).
 * Tout est optionnel : les défauts du moteur viennent du banc research.
 */
const rgb = z.tuple([z.number(), z.number(), z.number()])

/** une zone : `in`/`out` façonnent la sélection, `photo`/`dither` portent leur traitement */
const spotMask = z.object({
  mode: z.enum(['in', 'out', 'photo', 'dither']),
  pts: z.array(z.tuple([z.number(), z.number()])).min(3),
  /* zones `dither` seulement : leur trame. À défaut, celle de la recipe. */
  ink: rgb.optional(),
  paper: rgb.optional(),
  contrast: z.number().optional(),
  brightness: z.number().optional(),
  cell: z.number().optional(),
  /** un contour lissé qui passe par les points, au lieu de segments droits */
  curve: z.boolean().optional(),
})

const spotRecipe = z.object({
  keepColor: z.string().optional(),
  ink: rgb.optional(),
  paper: rgb.optional(),
  cell: z.number().optional(),
  contrast: z.number().optional(),
  brightness: z.number().optional(),
  boil: z.number().optional(),
  hueLo: z.number().optional(),
  hueSpan: z.number().optional(),
  satBoost: z.number().optional(),
  /** mode INVERT : la teinte keyée part dans le dither, tout le reste garde sa couleur */
  invert: z.boolean().optional(),
  /** la zone gardée en couleur reste à la résolution native de la photo (pas de trame) */
  keepSharp: z.boolean().optional(),
  fps: z.number().optional(),
  /** sélection par angle de teinte (remplace hueLo/hueSpan) */
  hueMode: z.boolean().optional(),
  hueTol: z.number().optional(),
  hueSoft: z.number().optional(),
  satMin: z.number().optional(),
  satSoft: z.number().optional(),
  /** zones dessinées, polygones normalisés sur l'image (cf. SpotMask) */
  masks: z.array(spotMask).optional(),
  /** `false` : aucune couleur ne poppe, tout est tramé sauf les zones `photo` */
  pop: z.boolean().optional(),
  ground: z.enum(['flat', 'photo', 'transparent']).optional(),
  groundMix: z.number().optional(),
  groundSat: z.number().optional(),
  groundLift: z.number().optional(),
})

/** a cover's windows on its image (percent of the image) */
const coverFrames = z.array(z.object({
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  w: z.number().positive().max(100),
  h: z.number().positive().max(100),
  /** `colour`: the raw image; an object: the frame's own screen. Without it, the cover's */
  look: z.union([
    z.literal('colour'),
    z.object({ ink: rgb.optional(), cell: z.number().optional(), contrast: z.number().optional() }),
  ]).optional(),
}))

/**
 * One width's setting (cf. `src/lib/cover-widths.ts`): only what differs from the width
 * above it, frames and their looks included. A width not written takes the one above.
 */
const widthSetting = z.object({
  word: z.string(),
  titleX: z.string(),
  titleY: z.string(),
  titleInk: z.enum(['light', 'dark']),
  titleScale: z.number().positive(),
  /** a framed cover only: the title placed by hand when stacked, not set in the column */
  titleFree: z.boolean(),
  height: z.string(),
  focal: z.object({ x: z.number(), y: z.number() }).partial(),
  frames: coverFrames,
  framesX: z.number().min(0).max(1),
  framesY: z.number().min(0).max(1),
  spot: spotRecipe.extend({ speed: z.number() }).partial(),
}).partial()

/**
 * Chaque hero d'article a SON schéma — pas de contrat commun (décision 2026-08-05) :
 * les heros peuvent être très différents. Le frontmatter porte `kind`, et
 * `CoverSlot.astro` assemble le bon composant. Ajouter un hero = un membre d'union
 * ici + une branche dans CoverSlot.
 */
/** what every cover shares: its words and their art-directed placement (cf. HeroPopColor) */
const coverLayout = z.object({
  alt: z.string(),
  /** le mot de couverture. À défaut, le titre de l'article. */
  word: z.string().optional(),
  kicker: z.string().optional(),
  place: z.string().optional(),
  method: z.string().optional(),
  vcap: z.string().optional(),
  /** art direction par image — vérifier ≥3:1 à CHAQUE breakpoint */
  titleX: z.string().optional(),
  titleY: z.string().optional(),
  titleYMobile: z.string().optional(),
  titleInk: z.enum(['light', 'dark']).optional(),
  /** the title's size, as a share of the cover type: 1 by default */
  titleScale: z.number().positive().optional(),
  height: z.string().optional(),
  focal: z.object({ x: z.number(), y: z.number() }).partial().optional(),
  /**
   * the image seen through these windows only, cut in its own rectangle (percent of the
   * image); the rest of the cover is paper. Drawn in the editor of `/ds/cover-frames`.
   */
  frames: coverFrames.optional(),
  /** where the image's rectangle sits across the cover, 0 left … 1 right */
  framesX: z.number().min(0).max(1).optional(),
  /** where it sits down the cover, 0 top … 1 bottom; 0.5, the default, centres it */
  framesY: z.number().min(0).max(1).optional(),
  /** the cover at 3840, 2560, 1920, 1080, 720 and on mobile: what each width sets over the one above */
  widths: z.object({ 3840: widthSetting, 2560: widthSetting, 1920: widthSetting, 1080: widthSetting, 720: widthSetting, mobile: widthSetting }).partial().optional(),
})

const popColorCover = coverLayout.extend({
  kind: z.literal('pop-color'),
  /** source EN COULEUR, jamais un PNG déjà dithéré — cf. `public/photos/source/` */
  src: z.string(),
  spot: spotRecipe.optional(),
})

/**
 * The screened video cover (HeroVideoDither): a short muted loop, screened frame by frame
 * by the same engine. Unlike pop-color, nothing pops by default (`spot.pop` is `false`).
 */
const videoDitherCover = coverLayout.extend({
  kind: z.literal('video-dither'),
  /** the loop: a short H.264 MP4 without sound, never shown as is */
  video: z.string(),
  /**
   * the still, in colour: the video's first frame, so nothing jumps when the video starts.
   * Shown before the video plays, in reduced motion, and the post's share image.
   */
  src: z.string(),
  /** the screen; `speed` is the video's playback rate, `fps` the screened frames per second */
  spot: spotRecipe.extend({ speed: z.number().optional() }).optional(),
})

const cover = z.discriminatedUnion('kind', [popColorCover, videoDitherCover])

const writing = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdoc}', base: './src/content/writing' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    pubDate: z.coerce.date(),
    tag: z.enum(['Essay', 'Note']),
    readTime: z.number(),
    /** language of the text; the site chrome stays in English */
    lang: z.enum(['en', 'fr']).default('en'),
    /** a run of posts, e.g. « You are the CEO » */
    series: z.string().optional(),
    /** the post's URL on the old Ghost blog, kept for future redirects */
    link: z.string().url().optional(),
    /** the same post in the other language: its slug. Written on both sides by the import. */
    translation: z.string().optional(),

    /* ---- champs de page d'article (optionnels : l'index n'en a pas besoin) ---- */
    /** chapeau sous le titre. À défaut, `description` est réutilisée. */
    dek: z.string().optional(),
    /** lieu affiché dans la barre de statistiques */
    place: z.string().optional(),
    /** numéro d'édition du mobilier print, ex. « Nº 014 » */
    edition: z.string().optional(),
    /** tags secondaires — `tag` reste le principal et porte l'accent */
    tags: z.array(z.string()).default([]),
    /** numéroter les sous-titres 01/02/03. À réserver aux vraies séquences. */
    numbered: z.boolean().default(false),
    cover: cover.optional(),
    /** kept in the repo, out of every list, the sitemap and the production build */
    draft: z.boolean().default(false),
  }),
})

const guides = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdoc}', base: './src/content/guides' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    tag: z.enum(['Guide']),
    chapters: z.string(),
  }),
})

export const collections = { writing, guides }
