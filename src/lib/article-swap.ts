/**
 * The article's scripts run once, at page load. LangSwitch swaps the <article> in place (la
 * vague): the new one comes from a fetched page, its scripts never run. So each script that
 * brings an article's element to life (the cover, the charts, the « à venir » tips, the
 * reading bar) mounts on a root, and LangSwitch tells them:
 *
 * - `article:in`, the new <article> is in the page, before the wave plays: mount it, so the
 *   cover already moves behind the wave;
 * - `article:out`, the old one is leaving: let go of what was mounted on it. It is told as
 *   the wave starts, the old article still pinned under it, but the wave starts at the
 *   title: nothing above it, the cover, shows any more.
 */
export const ARTICLE_IN = 'article:in'
export const ARTICLE_OUT = 'article:out'

/** runs `init` on the page now, then on each article swapped in */
export function onArticle(init: (root: ParentNode) => void): void {
  init(document)
  document.addEventListener(ARTICLE_IN, e => init((e as CustomEvent<HTMLElement>).detail))
}

/** runs `done` on each article swapped out */
export function onArticleOut(done: (root: HTMLElement) => void): void {
  document.addEventListener(ARTICLE_OUT, e => done((e as CustomEvent<HTMLElement>).detail))
}

export function tell(name: typeof ARTICLE_IN | typeof ARTICLE_OUT, article: HTMLElement): void {
  document.dispatchEvent(new CustomEvent(name, { detail: article }))
}
