# Architecture de ZWAP

ZWAP est une application web installable (PWA) en JavaScript « simple » : pas de framework, pas d'étape de
compilation. Le navigateur charge directement les fichiers du dépôt. Elle se compose de deux parties :

```
 téléphone (GitHub Pages)                    Cloudflare                     fédération
 ┌──────────────────────────┐   HTTPS   ┌─────────────────────┐   HTTPS   ┌────────────────────┐
 │ index.html + css/ + js/  │ ────────► │ Worker « zwap-api » │ ────────► │ player-padel.tppwb │
 │ (+ sw.js hors-ligne)     │ ◄──────── │ (+ KV : radio mp3)  │ ◄──────── │ .be (pages HTML)   │
 └──────────────────────────┘   JSON    └─────────────────────┘           └────────────────────┘
```

Le site de la fédération ne propose pas d'API : le Worker lit ses pages HTML, en extrait les données et les
renvoie en JSON (avec un cache de 5 min à 24 h selon la donnée). L'app affiche ce JSON.

## Arborescence

```
index.html          Structure de la page (aucun style ni script en ligne, sauf le thème au tout début)
css/                Styles, un fichier par écran / thème (voir « CSS » plus bas)
js/                 Code de l'app (modules ES)
sw.js               Service worker : fonctionnement hors ligne
manifest.json       Icône, nom et couleurs de l'app installée
worker/             Worker Cloudflare (API)
tests/              Tests automatiques
scripts/            Outils : serveur local, changement du numéro de version
docs/               Cette documentation
```

## Front-end (`js/`)

`main.js` est le seul point d'entrée : il importe chaque module et appelle sa fonction `init()` dans un ordre
précis. **Un module ne fait rien tout seul à l'import** (un test le vérifie), ce qui permet de les tester un par un.

| Dossier / fichier                                                      | Rôle                                                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api.js`                                                               | Adresse du Worker, `api(chemin)` : appel JSON avec message d'erreur lisible                                                                                                                                                                                   |
| `app-state.js`                                                         | État partagé entre écrans (joueur choisi, résultat affiché…), un seul objet `app`                                                                                                                                                                             |
| `calc.js`                                                              | Onglet Calcul : formule des points (`compute`), niveaux, affichage                                                                                                                                                                                            |
| `tabs.js`                                                              | Barre d'onglets                                                                                                                                                                                                                                               |
| `tournaments.js`                                                       | Onglet Tournois : liste, filtres, distance aux clubs                                                                                                                                                                                                          |
| `player/`                                                              | Onglet Joueur : `search` (recherche), `data` (fiches + caches), `favs` (profils enregistrés), `tournament-list`, `fiche` (noms touchables, fermeture des fenêtres), `stats` (fiche joueur : complète depuis le bouton statistiques, aperçu depuis un tournoi) |
| `tournament/`                                                          | Résultat d'un tournoi : `info` (nom/dates/club), `detail` (affichage), `tree` (arbre), `model` (calculs de probabilités)                                                                                                                                      |
| `install.js`, `radio.js`, `settings.js`, `update.js`, `register-sw.js` | Installation, radio, réglages, bandeau « Nouvelle version », service worker                                                                                                                                                                                   |
| `util/`                                                                | Petits outils partagés : DOM (`$`, `el`), stockage local, mise en forme                                                                                                                                                                                       |

Règles à respecter quand on ajoute du code :

- **Un module = un sujet.** Si un fichier dépasse ~500 lignes, c'est le signe qu'il faut le couper.
- **Pas d'effet de bord à l'import.** Tout ce qui s'exécute au démarrage va dans la fonction `init()` du module,
  appelée depuis `main.js`.
- **État partagé :** une variable modifiée par plusieurs écrans va dans `app-state.js` (`app.xxx`). Une variable
  utilisée par un seul écran reste dans le module de cet écran.
- **Les modules peuvent s'importer les uns les autres** (il existe des allers-retours, par exemple
  `player/search.js` ↔ `player/stats.js`) à condition de n'utiliser les fonctions importées qu'après le démarrage,
  jamais pendant l'import.
- Le stockage local passe toujours par `readJSON` / `writeJSON` (`util/storage.js`) : ils ne plantent jamais
  (navigation privée, stockage plein).

### Stockage local (clés `localStorage`)

| Clé                                                                     | Contenu                                                                                   | Durée     |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | --------- |
| `zwap_favs`, `zwap_last`                                                | profils enregistrés, dernier joueur choisi                                                | permanent |
| `zwap_me`                                                               | ancien profil unique (migré automatiquement vers `zwap_favs`)                             | –         |
| `zwap_theme`, `zwap_anim`, `zwap_vol`, `zwap_radio_on`, `zwap_radiotip` | réglages (thème, animations, radio)                                                       | permanent |
| `zwap_lvh`                                                              | historique du niveau (suivi seulement depuis l'installation)                              | permanent |
| `zwap_pl2`                                                              | fiches joueurs                                                                            | 12 h      |
| `zwap_pinfo`                                                            | résumé joueur (niveau, club)                                                              | 6 h       |
| `zwap_tb2`                                                              | résumés de tournois                                                                       | 6 h       |
| `zwap_pm`                                                               | matchs d'un joueur                                                                        | 3 h       |
| `zwap_ptl`                                                              | liste des tournois d'un joueur (affichée tout de suite, puis mise à jour en arrière-plan) | –         |
| `zwap_cp2`, `zwap_clubs2`                                               | positions des codes postaux, codes postaux des clubs                                      | permanent |

Les clés « cache » sont listées dans `KEYS_CACHE` (`js/settings.js`) : c'est ce que vide le bouton de vidage du cache.
`zwap_pl` et `zwap_cpuser` sont d'anciennes clés encore nettoyées par le code.

### CSS (`css/`)

Les fichiers sont chargés dans cet ordre (voir `index.html`) : `base` (couleurs, thème clair/sombre) → `layout`
(en-tête, onglets) → `components` (éléments partagés) → un fichier par écran (`calc`, `tournament`, `player`,
`stats`, `tournaments-tab`) → `install`, `settings`, `radio`. **L'ordre compte** : à spécificité égale, la règle la
plus basse gagne. Les classes des statistiques commencent par `z` et sont sous `#pstats2` pour éviter les collisions
avec les classes des autres écrans (une collision `.bar` avait déjà cassé une barre).

### Mise à jour de l'app

`index.html` contient un numéro de version (`<meta name="zwap-build">`). Toutes les 10 minutes (et quand on revient
sur l'app), `update.js` relit `index.html` ; si le numéro a changé, le bandeau « Nouvelle version » s'affiche.
**Avant chaque mise en ligne : `npm run bump`.** Le service worker est « réseau d'abord » : l'app est toujours à jour
quand il y a du réseau, et marche hors ligne avec la dernière copie sinon.

Si vous ajoutez, supprimez ou renommez un fichier de l'app : mettez à jour la liste `FILES` de `sw.js` **et** changez
`CACHE` (`zwap-v5` → `zwap-v6`…). `npm test` signale un oubli.

## Worker (`worker/src/`)

`index.js` : point d'entrée. Gère les requêtes `OPTIONS` (CORS), la radio (`/radio/…`), le cache Cloudflare, puis
appelle la route demandée (`routes.js`) et renvoie du JSON.

| Fichier                    | Rôle                                                                                                                                                                        |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `routes.js`                | Table des routes : chemin → { durée de cache, fonction } + vérification des paramètres                                                                                      |
| `config.js`                | Adresse de la fédération, version du cache (`CACHE_VERSION`), en-têtes                                                                                                      |
| `http.js`                  | Appel du site de la fédération (`http`)                                                                                                                                     |
| `response.js`, `errors.js` | Réponse JSON, erreur avec code HTTP (`ApiError`)                                                                                                                            |
| `html.js`                  | Petits outils de lecture HTML (`txt`, `textNodes`, `decodeEnt`)                                                                                                             |
| `parsers/`                 | Lecture des pages : `player` (fiche, points, matchs, tournois), `draw` (poules et tableaux), `tournament-page` (en-têtes, titres), `tournament-list`, `club`                |
| `services/`                | Une fonction par route compliquée : recherche de joueurs, `find-tournament`, `tournament-info`, `list-tournaments`, `tournaments-brief`, `clubs`, `player`, `players-batch` |
| `categories.js`            | Ordre de recherche des catégories d'un tournoi (par niveau et sexe du joueur)                                                                                               |
| `radio.js`                 | Sert les mp3 stockés dans Workers KV, avec lecture par morceaux (`Range`)                                                                                                   |

**Parseurs** (`parsers/`) : fonctions pures `HTML → objet`, sans réseau. C'est la partie la plus fragile (le site
de la fédération peut changer sans prévenir), donc la plus facile à tester : donnez-leur du HTML, regardez le résultat.

**`CACHE_VERSION`** (`config.js`) : à incrémenter quand le format d'une réponse change, sinon les anciennes
réponses restent en cache jusqu'à 24 h.

### Routes

| Route                     | Paramètres                             | Cache                              |
| ------------------------- | -------------------------------------- | ---------------------------------- |
| `/api/search`             | `q` (≥ 2 lettres)                      | 5 min                              |
| `/api/player`             | `id`                                   | 5 min                              |
| `/api/players`            | `ids` (≤ 10, séparés par des virgules) | 5 min                              |
| `/api/player-matches`     | `id`                                   | 5 min                              |
| `/api/player-tournaments` | `id`                                   | 5 min                              |
| `/api/tournament`         | `id`, `player`                         | 5 min                              |
| `/api/tournaments`        | –                                      | 30 min                             |
| `/api/tournaments-brief`  | `ids` (≤ 40)                           | 1 h                                |
| `/api/tournament-info`    | `id`                                   | 1 h                                |
| `/api/clubs`              | `ids` (≤ 10, `id` ou `id~nom`)         | 24 h                               |
| `/api/club-debug`         | `id`                                   | 5 min (diagnostic)                 |
| `/radio/<fichier>`        | –                                      | 5 min (`tracks.json`) / 24 h (mp3) |

`?debug=1` ajoute à certaines routes des extraits du texte lu (aide quand le site de la fédération change).

## Tests

| Commande                                | Ce qu'elle vérifie                                                                                                                                                                                                            | Durée     |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `npm test`                              | Tests unitaires (formule, mise en forme, modèle de tableau), cohérence du projet (fichiers, liste hors-ligne, version) et **Worker complet** avec une fédération simulée (toutes les routes, erreurs, cache, radio, parseurs) | ~2 s      |
| `npm run lint` / `npm run format:check` | Erreurs de code (variable inconnue, import manquant, variable inutilisée…) / mise en forme                                                                                                                                    | ~3 s      |
| `npm run test:e2e`                      | Parcours complets dans un vrai navigateur (Chromium) : 16 parcours, 360 étapes (calcul, joueur, tournois, réglages, radio, installation, mise à jour, thème sombre, petits écrans) comparées à une référence                  | ~1 min 30 |

Les tests d'ensemble (`tests/worker/baseline.json`, `tests/e2e/baseline.json`) sont des « photos de référence » :
si un changement **voulu** modifie le résultat, on le constate (le test échoue en indiquant où), puis on enregistre la
nouvelle référence (`UPDATE=1 npm test` pour le Worker, `npm run test:e2e:update` pour le navigateur) et on relit le
diff avant de commiter. Aucun test n'utilise le vrai site de la fédération ni le vrai Worker : tout est simulé.
**Un test vert ne garantit donc pas que le site de la fédération n'a pas changé** : après une mise en ligne, un coup
d'œil sur l'app réelle reste nécessaire.

## Accès au Worker

- Un navigateur envoie l'en-tête `Origin`. S'il ne fait pas partie de `ALLOWED_ORIGINS` (`worker/src/config.js` : `https://emvg.github.io` et `http://localhost:8080` pour le développement), le Worker répond 403 avant tout travail.
- Sans en-tête `Origin` (curl, tests, lecteur audio simple), la requête est acceptée.
- Un nouveau domaine (par exemple un nom de domaine personnel) doit être ajouté à `ALLOWED_ORIGINS`, puis le Worker redéployé, sinon le site sera refusé.
- « Tournoi introuvable » (404) est retenu 60 s. Les erreurs 400 (paramètre invalide) et 502 (fédération) ne le sont pas.

## Contrôle du site de la fédération (« canari »)

- `npm run canary` (`scripts/canary.mjs`, contrôles dans `scripts/canary-checks.mjs`) lit de vraies pages avec le code du Worker (recherche, fiche, points, victoires/défaites, liste et tableaux de tournois) et vérifie que le résultat a la bonne forme. Une vingtaine de requêtes, l'une après l'autre. Numéro de joueur de référence : `CANARY_PLAYER` ou l'argument (par défaut `1113717`).
- `.github/workflows/canary.yml` le lance chaque matin ; en cas d'échec GitHub envoie un e-mail. Une liste de tournois vide peut venir d'une période sans tournoi : vérifier à la main avant de s'inquiéter. Sur un dépôt public, GitHub suspend les tâches planifiées après 60 jours sans activité : un envoi ou un clic sur « Run workflow » les relance.
- `.github/workflows/check.yml` lance `npm run check` à chaque envoi.
- `npm run record-pages` enregistre de vraies pages dans `tests/worker/pages/` (ignoré par git, noms de joueurs) ; `tests/worker/real-pages.test.mjs` les lit avec les parseurs. Sans ce dossier, ces tests sont ignorés.
- `tests/worker/canary.test.mjs` vérifie le canari lui-même sur le faux site de la fédération (cas normal, page changée, site en panne).

## Polices

« Bricolage Grotesque » (latin, graisses 500/700/800) est hébergée dans `fonts/` et déclarée dans `css/fonts.css` : aucune requête vers Google. Les fichiers sont dans `sw.js` (hors ligne). Détails et licence : `fonts/README.md`. Les caractères hors latin (latin-ext) retombent sur la police du système.
