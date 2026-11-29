/**
 * The framed cover the `/ds/` pages show: Pierrick's Google Flow loop of the conduits, and
 * five frames chosen to start from (the stairs, the junction box, the tit on its cable, the
 * bundle on the right, the stream). In percent of the image; the editor redraws them.
 */
import type { CoverFrame, SpotRecipe } from '../hero/HeroPopColor.astro'

export const gainesFlow = {
  video: '/ds/cover-video/gaines-flow.mp4',
  photo: {
    src: '/ds/cover-video/gaines-flow.jpg',
    alt: 'Des gaines électriques qui pendent d’un mur en chantier, une mésange posée sur un câble, un torrent au pied du mur',
  },
  title: 'C’est le moment de perdre du temps',
  recipe: {
    ink: [27, 26, 22],
    paper: [237, 235, 228],
    cell: 2,
    contrast: 1.3,
    brightness: 0,
    boil: 0.05,
    fps: 12,
    speed: 1,
  } satisfies SpotRecipe,
}

export const coverFrames: CoverFrame[] = [
  { x: 4, y: 4, w: 30, h: 24 },
  { x: 66, y: 6, w: 28, h: 12 },
  { x: 38, y: 32, w: 26, h: 15 },
  { x: 70, y: 42, w: 24, h: 26 },
  { x: 10, y: 80, w: 56, h: 14 },
]
