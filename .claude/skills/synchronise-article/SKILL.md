---
name: synchronise-article
description: Reprend dans l'article du blog une correction que Pierrick a faite dans sa note du vault après la publication. Compare la date de la note à celle du dernier commit de l'article, montre ce qui a changé, propose de le reporter dans le `.mdoc`. Utilise cette skill dès que Pierrick dit « synchronise l'article », « reprends ma correction du vault », ou dit avoir retouché une note déjà publiée.
---

# Synchroniser un article avec sa note du vault

`scripts/vault-to-post.ts` ne sert qu'à l'import initial. Une fois publié, l'article vit dans le blog, cover comprise. Mais Pierrick corrige parfois la note du vault après coup : cette skill reporte ces corrections dans le `.mdoc`. C'est un travail de lecture et de jugement, fait par le modèle : jamais de réimport, qui écraserait le blog.

Le vault est `~/ContainersData/obsidian/vault/` : tu le lis, tu n'y écris rien. S'il n'est pas monté (une VM de crewbox, par exemple), dis-le et arrête-toi.

## 1. Trouver la note

Cherche d'abord dans `20-29 Areas/24 Writing/24.13 Publiés/24.13.1 Articles`, puis dans `24.12 En cours`. L'article est `src/content/writing/<slug>.mdoc` (ou `.md` : cherche les deux). La note correspond par le `link` du frontmatter quand l'article vient de Ghost (le slug en est issu), sinon par le titre (le `title:` de l'article, ou le nom de fichier de la note sans « FR - » ni « (EN) »). Une note renommée depuis la publication ne se retrouve pas par le titre : cherche alors une phrase de l'article dans le vault (`grep -rl`). Une traduction a sa propre note : ne synchronise que celle dont Pierrick parle, et signale si l'autre de la paire a aussi bougé.

Si deux notes se disputent le titre, ou aucune : demande à Pierrick laquelle, ne devine pas.

## 2. Comparer les dates

```sh
stat -c '%y' "<la note>"
git log -1 --format=%cI -- src/content/writing/<slug>.mdoc
```

Avant tout, `git fetch origin` : l'article à comparer est celui de `origin/main` (`git show origin/main:src/content/writing/<slug>.mdoc`), pas celui de la branche où tu te trouves. S'il n'est pas encore sur `main`, prends sa branche (`origin/<branche>`) et dis laquelle.

Un commit qui ne touche ni au corps ni aux mots (cover, alt, frontmatter, rangement) ne compte pas : regarde `git log -3 --format='%cI %s' -- <le fichier>` et prends la date du dernier commit qui a changé le texte.

- **Le blog est plus récent, ou la note n'a rien de neuf** : dis-le, avec les deux dates, et ne fais rien. Un commit du blog postérieur à la note signifie que le blog a la dernière version ; ne reporte rien à contresens.
- **La note est plus récente** : continue. La date d'un fichier peut mentir (synchronisation du vault, simple ouverture) : ce qui compte est le diff de sens de l'étape suivante, et « rien n'a changé » est une réponse valable.

## 3. Le diff de sens

Lis la note et le `.mdoc`, et compare **paragraphe par paragraphe**, sur le sens et les mots, pas sur les octets. Ignore ce que l'import transforme (la liste est dans l'en-tête de `scripts/vault-to-post.ts`) :

- le frontmatter, qui est recalculé (`posted_on` → `pubDate`, `readTime`, `description`, `tag`, tags en libellés) ;
- les callouts `> [!note]` devenus `{% callout %}`, le callout « importé depuis le blog » et les drapeaux Ghost, qui disparaissent ; les 💡 retirés ;
- les wikilinks et liens Ghost devenus `/writing/<slug>`, ou du texte simple ;
- les images `![[…]]` devenues `{% figure %}`, avec leur alt, copiées dans `public/writing/<slug>/` ;
- les titres sans emoji ni gras, décalés d'un niveau quand la note utilise `#` ;
- l'espacement français (espaces insécables avant `; : ? ! »`) ;
- les citations terminées par leur source, devenues `{% quote %}`.

Il reste les vraies différences : mot changé, phrase ajoutée ou retirée, paragraphe déplacé, lien corrigé, image remplacée. Classe chacune :

- **à reporter** : la note a changé, le blog a encore l'ancien texte ;
- **propre au blog** : ce qui n'existe que dans le `.mdoc` (voir l'étape 4) : à laisser ;
- **conflit** : les deux ont changé le même passage. Montre les deux versions et laisse Pierrick trancher.

## 4. La règle

- **Les mots de Pierrick se reportent sans paraphrase** (AGENTS.md) : tu recopies sa correction telle quelle, avec les conventions du blog (espaces insécables français, callouts et figures en Markdoc), sans la reformuler ni la « corriger ». Une coquille que tu vois dans sa note se signale à côté.
- **Tu ne touches jamais** au bloc `cover:` du frontmatter, aux composants et balises Markdoc propres au blog (schémas, graphes animés, `{% quote %}` ajoutés à la main…), ni à rien qui n'existe que dans le blog : ajouts, retouches faites depuis dans le repo, alts d'image déjà écrits. L'absence d'un de ces éléments dans la note n'est pas une suppression à reporter.
- Le frontmatter ne se resynchronise pas, sauf ce que Pierrick demande. Un `title` ou un `link` qui change change le slug et les redirections : c'est une décision, qui lui revient.
- Une image neuve de la note se copie dans `public/writing/<slug>/` comme l'import le fait (sans réencoder), avec un alt que tu proposes à Pierrick dans la proposition (l'import le tire de `scripts/image-alts.json`, que tu peux alors compléter) ; jamais une photo dithérée de `public/photos/`.

## 5. Montrer, puis écrire

Avant d'écrire quoi que ce soit, montre la proposition à Pierrick : pour chaque différence à reporter, l'ancien texte du blog, le nouveau texte de la note, et le classement de l'étape 3. Puis les éléments propres au blog que tu as laissés, en une ligne. Attends son accord ; il peut en refuser une partie. Si une différence change ce qui se voit (image, titre, callout, mise en page), la review crit vient **avant** le push : AGENTS.md, rien de visible n'entre dans `src/` sans son œil.

Puis, sur une branche partie de `origin/main` (`sync-<slug>`) : édite le `.mdoc`, lance `pnpm lint`, commit qui nomme l'article et la date de la note, push de la branche, PR vers `main`, avec dans sa description la liste des différences reportées. **Jamais de push sur `main`** : il publie. Le merge reste au go de Pierrick. 
