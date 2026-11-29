/**
 * The framed cover the `/ds/` pages show: Pierrick's Google Flow loop of the conduits, seen
 * through three large frames on its subjects (the cables that move, on the right; the tit on
 * its cable; the stream at the foot of the wall). In percent of the image; the editor
 * redraws them. The image sits on the right of the cover, clear of the title.
 */
import type { CoverFrame, SpotRecipe } from '../hero/HeroPopColor.astro'

export const coverFrames: CoverFrame[] = [
  { x: 78, y: 6, w: 22, h: 64 },
  { x: 28, y: 27, w: 46, h: 26 },
  { x: 4, y: 76, w: 92, h: 20 },
]

/**
 * The tit is lost in the screen: its frame shows the raw image (a photo zone), the one spot of
 * colour on the cover. The zone runs a little past the frame, whose clip gives the clean edge.
 */
const titSpot: [number, number][] = [[0.27, 0.26], [0.75, 0.26], [0.75, 0.54], [0.27, 0.54]]

export const gainesFlow = {
  video: '/ds/cover-video/gaines-flow.mp4',
  photo: {
    src: '/ds/cover-video/gaines-flow.jpg',
    alt: 'Des gaines électriques qui pendent d’un mur en chantier, une mésange posée sur un câble, un torrent au pied du mur',
  },
  title: 'C’est le moment de perdre du temps',
  framesX: 1,
  recipe: {
    ink: [27, 26, 22],
    paper: [237, 235, 228],
    cell: 2,
    contrast: 1.3,
    brightness: 0,
    boil: 0.05,
    fps: 12,
    speed: 1,
    masks: [{ mode: 'photo', pts: titSpot }],
  } satisfies SpotRecipe,
}
