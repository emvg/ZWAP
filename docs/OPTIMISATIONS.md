# Idées d'optimisation (à décider plus tard)

Relevées pendant la relecture complète du code. **Rien de tout cela n'est fait** : la restructuration n'a volontairement
changé aucun comportement. Classées par intérêt (🔴 fort, 🟠 moyen, 🟢 confort).

## Quota Cloudflare (le vrai goulot d'étranglement)

Le plan gratuit permet 100 000 requêtes Worker par jour, et **une réponse servie par le cache compte aussi**.

- ✅ **FAIT** — _Un appel par joueur à l'ouverture d'un tournoi._ Route `/api/players?ids=…` (10 joueurs par requête, cache 12 h conservé côté site, retour automatique aux appels individuels si la route échoue). Ancien constat : `tournament/detail.js` demande jusqu'à 60 fiches joueur
  (`/api/player?id=…`) une par une pour connaître les niveaux. Ouvrir un tournoi peut donc coûter ~60 requêtes Worker.
  Piste : une route `/api/players?ids=1,2,3…` qui renvoie les niveaux en une seule requête (le Worker garde son cache
  par joueur). Gain estimé : 5 à 10 fois moins de requêtes sur l'usage le plus fréquent.
- ✅ **FAIT (lots de 8)** — _Lots trop petits pour les résumés de tournois._ `BRIEF_BATCH` dans `js/api.js`. Surveiller `npx wrangler tail` : si des erreurs « Exceeded CPU » apparaissent, baisser la valeur. Ancien constat : `tournament/info.js` envoie 4 identifiants par appel
  (`/api/tournaments-brief`) alors que le Worker accepte 40. Un lot de 10 reste sous la limite de 50 sous-requêtes
  par invocation du plan gratuit (1 à 2 sous-requêtes par tournoi).
- 🟠 **Radio : tout le mp3 est relu dans KV à chaque requête `Range`** (`worker/src/radio.js` charge le fichier en
  mémoire puis en découpe un morceau). Une écoute = plusieurs lectures KV (limite : 100 000 par jour) et de la mémoire
  Worker. Pistes : mettre la réponse complète dans le cache Cloudflare (`caches.default`) ; ou découper chaque morceau
  en blocs de ~1 Mo dans KV.
- ✅ **FAIT (« introuvable » seulement)** — _Erreurs non mises en cache._ Un tournoi introuvable (404) est retenu 60 s (`TTL_NOT_FOUND`, `worker/src/config.js`). Les erreurs 502 de la fédération ne sont volontairement pas retenues : le site refait un essai immédiat qui doit pouvoir réussir. Ancien constat : Un identifiant invalide ou un tournoi introuvable retourne la fédération à chaque
  essai. Un « cache négatif » de 30 à 60 s protégerait la fédération (et le quota) contre les rafales.
- ✅ **FAIT (partiellement)** — _CORS ouvert à tous._ Un navigateur qui appelle depuis un autre site que `ALLOWED_ORIGINS` (`worker/src/config.js`) reçoit 403 sans aucun appel à la fédération. Limites : la requête compte quand même dans le quota Cloudflare, et `curl` (sans en-tête Origin) passe encore. Pour aller plus loin : règle de limitation de débit gratuite dans le tableau de bord Cloudflare. Ancien constat : N'importe quel site peut appeler le Worker et consommer le quota. Restreindre à
  `https://emvg.github.io` (et `http://localhost:8080` pour le développement) ; ajouter éventuellement une règle de
  limitation de débit Cloudflare (gratuite).
- 🟢 Les routes de diagnostic (`/api/club-debug`, `?debug=1`) sont publiques : à retirer ou protéger une fois le site
  de la fédération stable.

## Fiabilité des parseurs

- ✅ **FAIT** — _Pas de vrai HTML enregistré._ `npm run canary` (et GitHub Actions chaque matin) lit de vraies pages avec le code du Worker ; `npm run record-pages` enregistre de vraies pages en local pour `tests/worker/real-pages.test.mjs` (dossier ignoré par git : il contient des noms de joueurs). Ancien constat : Les tests utilisent du HTML de synthèse construit d'après les parseurs : ils
  détectent une régression de code, pas un changement du site de la fédération. Piste : enregistrer 5–6 vraies pages
  (fiche joueur, ranking, VictoryDefeat, un tournoi à poules, un tableau, une liste) dans `tests/worker/pages/` (sans
  données personnelles sensibles) et en faire des tests ; un script « canari » (GitHub Action quotidienne) qui lit une
  fiche connue et alerte si le format change.
- 🟠 `parseRanking` et `parseMatches` reposent sur de grosses expressions régulières appliquées au texte de la page :
  efficaces mais fragiles. Si le site ajoute un mot, tout casse d'un coup. Lire le tableau HTML cellule par cellule
  serait plus robuste (si le site garde une structure stable).
- 🟠 `findTournament` essaie les catégories l'une après l'autre. Paralléliser par petits lots (3 à 4) et s'arrêter au
  premier résultat réduirait le temps d'attente sur les gros tournois.
- 🟢 Dans `tournaments-brief`, la page d'un tournoi est lue puis analysée deux fois (en-tête, puis liste de
  catégories). Un seul `parse` suffirait (CPU limité à 10 ms par requête sur le plan gratuit).

## Performance du front

- 🟠 **Le stockage local est relu en entier à chaque accès.** Par exemple `getPlayerSummary` parse tout `zwap_pinfo`
  pour chaque profil affiché. Garder une copie en mémoire (comme `briefCache` / `playerCache`) et n'écrire que lors des
  changements.
- ✅ **FAIT** — _Polices Google._ `fonts/` + `css/fonts.css` (3 graisses latin, ~66 Ko, licence OFL), dans le cache hors ligne (`zwap-v6`). Ancien constat :
- 🟠 **Polices Google** : une requête externe au démarrage (et un souci RGPD en Europe). Héberger la police
  « Bricolage Grotesque » (sous-ensemble latin en `woff2`, ~30 Ko) dans le dépôt et l'ajouter à la liste hors-ligne.
- 🟠 **24 fichiers au premier chargement.** Sans conséquence avec HTTP/2 et le cache du service worker, mais un petit
  « bundle » (esbuild, une commande) donnerait un premier affichage plus rapide. À envisager seulement si le temps de
  démarrage devient un souci : le projet n'a aujourd'hui aucune étape de compilation, et c'est un atout.
- 🟢 `<link rel="modulepreload">` pour `js/main.js` dans `index.html`.
- 🟢 Service worker : stratégie « stale-while-revalidate » pour css/js (affichage immédiat, mise à jour en
  arrière-plan) au lieu de réseau d'abord avec délai de 2,5 s.

## Lisibilité / maintenance

- 🟠 **Fonctions encore longues** : `tournament/detail.js` (`drawProgress`, ~120 lignes), `player/stats.js`
  (`drawStats`, `matchList`), `radio.js` et `settings.js` (une grande fonction `init` chacune), `tournaments.js`
  (440 lignes : séparer la partie « distance / clubs » dans `tournaments-geo.js`). À découper par morceaux
  de 30–40 lignes, un test de parcours (`test:e2e`) filtrant les régressions.
- 🟠 **Noms courts à l'intérieur des fonctions** (`c`, `d`, `x`, `mt`, `lv`…) : la restructuration a renommé les noms
  partagés entre fichiers, pas les variables locales (risque et gain faibles par rapport au volume).
- 🟠 **Typage léger** : ajouter `// @ts-check` et des commentaires JSDoc décrivant les objets échangés avec l'API
  (joueur, tournoi, paire, match). VS Code signale alors les fautes de frappe sur les propriétés, sans compiler.
- 🟢 Chaînes de texte (français) mélangées au code : un fichier `js/texts.js` faciliterait une version
  néerlandaise (la Belgique est bilingue).
- 🟢 Quelques scories : tests de présence devenus inutiles (`if (!API_URL)`), constantes magiques répétées
  (`[50,100,200,300,400,500,700,1000]` apparaît dans `calc.js` et `tournaments.js`).

## Accessibilité

- 🟠 Fenêtres (`aria-modal`) sans « piège à focus » : au clavier, Tab sort de la fenêtre. À corriger ensemble
  (focus au premier élément à l'ouverture, retour au bouton à la fermeture).
- 🟠 Onglets `role="tablist"` sans navigation aux flèches (←/→), attendue avec ce rôle.
- 🟢 Vérifier le contraste des textes secondaires (`--mute`) en thème clair et sombre (outil Lighthouse).

## Automatisation (GitHub)

- ✅ **FAIT (en partie)** — `npm run check` à chaque envoi et contrôle de la fédération chaque matin (`.github/workflows/`). Reste à faire : déploiement automatique du Worker et numéro de version automatique. Ancien constat :
- 🟠 **GitHub Actions** : à chaque `push`, lancer `npm run check` (lint, format, tests) ; à chaque `push` sur `main`,
  déployer le Worker (`wrangler deploy`, avec un jeton Cloudflare stocké dans les « secrets » du dépôt — jamais dans le
  code) et injecter automatiquement le numéro de version (fin du `npm run bump` manuel).
- 🟢 Protéger `main` (relecture obligatoire d'une branche avant fusion) quand d'autres développeurs rejoindront.
- 🟢 Un fichier `CHANGELOG.md` alimenté à chaque mise en ligne.

## Produit

Rappel des idées déjà évoquées dans la conversation : calcul à partir des noms des joueurs (avec un bouton « moi »),
lien de partage d'un résultat, anneau animé de la radio, cache des mp3 de la radio côté Cloudflare (déjà listé plus haut).
