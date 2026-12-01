/**
 * The article's scripts run once, at page load. LangSwitch swaps the <article> in place (la
 * vague): the new one comes from a fetched page, its scripts never run. So each script that
 * brings an element of the article's text to life (the charts, the « à venir » tips) mounts
 * on a root, and LangSwitch tells it `article:in` once the new <article> is in the page,
 * before the wave plays. The cover is not one of them: both versions share it, and the
 * live one stays.
 */
export const ARTICLE_IN = 'article:in'

/** runs `init` on the page now, then on each article swapped in */
export function onArticle(init: (root: ParentNode) => void): void {
  init(document)
  document.addEventListener(ARTICLE_IN, e => init((e as CustomEvent<HTMLElement>).detail))
}

export function tellArticleIn(article: HTMLElement): void {
  document.dispatchEvent(new CustomEvent(ARTICLE_IN, { detail: article }))
}
