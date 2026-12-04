/**
 * DS study (dev only): the stops of the « Survivre à l'IA » series map, one per post, in the
 * order they come out (Pierrick, 04/12/2026, through Calliope). None is written yet. The
 * one-line pitch is his idea, set down by an agent: provisional wording.
 */
export interface Stop {
  slug: string
  title: string
  pitch: string
  written: boolean
}

export const STOPS: Stop[] = [
  { slug: 'acceptation', title: 'Acceptation', pitch: 'Il faut accepter que le métier a changé.', written: false },
  { slug: 'apprentissage', title: 'Apprentissage', pitch: 'Apprendre plus que jamais, les nouveaux usages comme les anciens.', written: false },
  { slug: 'confiance', title: 'Confiance', pitch: 'Faire confiance aux agents prend du temps, et elle danse quand les modèles changent.', written: false },
  { slug: 'fun', title: 'Fun', pitch: 'Amusez-vous, osez perdre du temps pour prendre du plaisir.', written: false },
  { slug: 'hauteur', title: 'Hauteur', pitch: 'Prendre de la hauteur, apprendre à relire l’important.', written: false },
  { slug: 'focus', title: 'Focus', pitch: 'La créativité demande toujours d’être à fond, pas en multitâche.', written: false },
  { slug: 'exigence', title: 'Exigence', pitch: 'Rester plus critique que jamais sur la qualité.', written: false },
  { slug: 'ambition', title: 'Ambition', pitch: 'Voir grand.', written: false },
  { slug: 'sortir', title: 'Sortir', pitch: 'Le danger de s’isoler.', written: false },
]
