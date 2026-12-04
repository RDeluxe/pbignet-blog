/**
 * DS study (dev only): the content of the « AI glossary » series page, shared by its three
 * directions (`/ds/ai-glossary-*`). Provisional: only `compound effect` is Pierrick's (his
 * gloss, as dictated). The six others are filler taken from his notes, `filler: true`, with
 * glosses written by an agent to fill the layout: they say so on the page.
 */
export interface GlossaryTerm {
  slug: string
  term: string
  /** IPA, British */
  ipa: string
  /** part of speech, as a dictionary abbreviates it */
  pos: 'n.' | 'phr.'
  /** the sense, in French: the reader's text */
  gloss: string
  /** the example, in italics under the sense */
  example?: string
  /** a post exists: a live link; else the « à venir » link */
  written: boolean
  /** a stand-in, not a term Pierrick gave */
  filler: boolean
  /** cross-references, by slug */
  see: string[]
  /** the family the word belongs to: its column on the map (« La carte ») */
  family: Family
}

/** four families, the four columns of the map, in their order on the sheet */
export type Family = 'output' | 'context' | 'loop' | 'judgment'
export const FAMILIES: { key: Family, label: string }[] = [
  { key: 'output', label: 'What it makes' },
  { key: 'context', label: 'What it reads' },
  { key: 'loop', label: 'How it runs' },
  { key: 'judgment', label: 'What stays ours' },
]

export const TERMS: GlossaryTerm[] = [
  {
    slug: 'compound-effect',
    term: 'Compound effect',
    ipa: '/ˈkɒm.paʊnd ɪˈfekt/',
    pos: 'n.',
    gloss: 'Avec l’IA, chaque élément qu’on met dans le code influence le suivant.',
    example: 'Un petit truc de merde au début génère une énorme pile de merde à la fin.',
    written: true,
    filler: false,
    see: ['slop', 'review-bottleneck'],
    family: 'output',
  },
  {
    slug: 'context-engineering',
    term: 'Context engineering',
    ipa: '/ˈkɒn.tekst ˌen.dʒɪˈnɪə.rɪŋ/',
    pos: 'n.',
    gloss: 'Choisir ce que le modèle lit avant d’écrire. Le prompt n’en est qu’une ligne.',
    written: false,
    filler: true,
    see: ['harness'],
    family: 'context',
  },
  {
    slug: 'everything-is-a-loop',
    term: 'Everything is a loop',
    ipa: '/ˈev.ri.θɪŋ ɪz ə luːp/',
    pos: 'phr.',
    gloss: 'Un agent ne fait qu’une chose : essayer, regarder, recommencer.',
    written: false,
    filler: true,
    see: ['harness'],
    family: 'loop',
  },
  {
    slug: 'harness',
    term: 'Harness',
    ipa: '/ˈhɑː.nɪs/',
    pos: 'n.',
    gloss: 'Tout ce qu’on construit autour du modèle pour qu’il travaille : outils, règles, mémoire.',
    written: false,
    filler: true,
    see: ['context-engineering', 'everything-is-a-loop'],
    family: 'context',
  },
  {
    slug: 'review-bottleneck',
    term: 'Review bottleneck',
    ipa: '/rɪˈvjuː ˈbɒt.əl.nek/',
    pos: 'n.',
    gloss: 'L’IA écrit plus vite qu’on ne relit. Le goulot, c’est nous.',
    written: false,
    filler: true,
    see: ['slop', 'taste'],
    family: 'loop',
  },
  {
    slug: 'slop',
    term: 'Slop',
    ipa: '/slɒp/',
    pos: 'n.',
    gloss: 'Ce qui a l’air fini et ne l’est pas.',
    written: false,
    filler: true,
    see: ['compound-effect'],
    family: 'output',
  },
  {
    slug: 'taste',
    term: 'Taste',
    ipa: '/teɪst/',
    pos: 'n.',
    gloss: 'Ce qui reste à l’humain quand tout le reste se génère.',
    written: false,
    filler: true,
    see: ['review-bottleneck'],
    family: 'judgment',
  },
]

export const bySlug = (slug: string): GlossaryTerm => TERMS.find(t => t.slug === slug)!

/** the order the posts come out in: the written ones first, then the list */
export const BY_ISSUE: GlossaryTerm[] = [...TERMS.filter(t => t.written), ...TERMS.filter(t => !t.written)]

/** a plate's number in Roman numerals, 1 → I, 14 → XIV */
export function roman(n: number): string {
  const steps: [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]
  let out = ''
  for (const [v, r] of steps) {
    for (; n >= v; n -= v) out += r
  }
  return out
}
