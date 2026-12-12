# Passage à la nouvelle structure

Ce qui change pour qui connaissait l'ancienne organisation (un gros `index.html` + un gros `worker/src/index.js`).

## Ce qui n'a pas changé

Tout ce que fait l'app et l'API : mêmes écrans, mêmes textes, mêmes requêtes, mêmes réponses. Les données déjà
enregistrées sur les téléphones (profils, réglages, caches) sont conservées.

## Où est passé le code

| Avant                                      | Maintenant                                          |
| ------------------------------------------ | --------------------------------------------------- |
| `index.html` : `<style>` (≈ 340 lignes)    | `css/*.css` (11 fichiers, un par écran / thème)     |
| `index.html` : `<script>` (≈ 1 420 lignes) | `js/` (22 modules ES, démarrés par `js/main.js`)    |
| `worker/src/index.js` (1 145 lignes)       | `worker/src/` (routes, parsers/, services/, radio…) |
| `const ZBUILD="…"` dans le script          | `<meta name="zwap-build">` dans `index.html`        |
| `sw.js` : cache `zwap-v4`, 5 fichiers      | cache `zwap-v5`, liste complète des fichiers        |

## Nouvelle façon de travailler

| Avant                               | Maintenant                                                  |
| ----------------------------------- | ----------------------------------------------------------- |
| Copier `zwap.html` sur `index.html` | Modifier directement les fichiers de `css/` et `js/`        |
| Changer `ZBUILD` à la main          | `npm run bump` avant la mise en ligne                       |
| Aucun contrôle automatique          | `npm run check` (rapide) et `npm run test:e2e` (navigateur) |
| `npx wrangler deploy`               | inchangé (`cd worker && npx wrangler deploy`)               |

Les téléphones qui ont l'ancienne version reçoivent la nouvelle automatiquement (le bandeau « Nouvelle version »
apparaît ; l'ancien repère `ZBUILD` est gardé en commentaire dans `index.html` pour cela, il pourra être retiré dans
quelques semaines avec `scripts/bump-build.mjs`).

## Retour en arrière

La version d'avant la restructuration est conservée : étiquette `v0-initial` et branche `backup/initial`. Pour
republier l'ancienne version sans toucher à `main` : dans GitHub, _Settings → Pages → Branch_ → `backup/initial`.
