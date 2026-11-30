/**
 * The framed cover the `/ds/` pages show: Pierrick's Google Flow loop of the conduits, seen
 * through large frames on its subjects (the cables that move, on the right; the tit on its
 * cable; the stream at the foot of the wall). In percent of the image; the editor redraws
 * them, and gives each its look.
 */
import type { CoverFrame, SpotRecipe } from '../hero/HeroPopColor.astro'

// Pierrick's recipe of 29/11, drawn in the editor and set as is
export const coverFrames: CoverFrame[] = [
  { x: 78, y: 6, w: 22, h: 64 },
  { x: 39.7, y: 30.3, w: 32.6, h: 20 },
  { x: 4, y: 74.4, w: 96, h: 21 },
  { x: 3.9, y: 54.7, w: 53.1, h: 14.1 },
]

export const gainesFlow = {
  video: '/ds/cover-video/gaines-flow.mp4',
  photo: {
    src: '/ds/cover-video/gaines-flow.jpg',
    alt: 'Des gaines électriques qui pendent d’un mur en chantier, une mésange posée sur un câble, un torrent au pied du mur',
  },
  title: 'C’est le moment de perdre du temps',
  framesX: 0.5,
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
