# ZWAP

Application gratuite et installable (PWA) pour les joueurs de padel de la fédération belge :

- **Joueur** : recherche d'un joueur, ses tournois, adversaires, poules et tableaux avec les chances de gagner, statistiques
  (points par mois, niveau, matchs victoires / défaites), profils enregistrés.
- **Tournois** : liste filtrable (période, niveau, nom, distance).
- **Calcul** : points gagnés ou perdus selon les niveaux des deux paires (formule expliquée dans l'app).

Les données viennent du site de la fédération ([player-padel.tppwb.be](https://player-padel.tppwb.be)) via un petit
Worker Cloudflare qui en lit les pages. Aucune donnée personnelle n'est collectée : les profils enregistrés restent sur
le téléphone.

Site : <https://emvg.github.io/ZWAP/>

## Démarrer

Prérequis : [Node.js](https://nodejs.org) 20 ou plus.

```bash
npm install            # outils de développement (une seule fois)
npm start              # ouvre l'app sur http://localhost:8080
npm run check          # lint + mise en forme + tests (rapide)
npm run test:e2e       # parcours dans un vrai navigateur (1 min 30 ; une fois : npx playwright install chromium)
```

L'app appelle le Worker en ligne (`js/api.js`). Les modules JavaScript exigent `http://` : double-cliquer sur
`index.html` ne fonctionne pas, utilisez `npm start`.

## Mettre en ligne

**Le site (GitHub Pages)** : le dépôt entier est publié tel quel, il n'y a pas de compilation.

1. `npm run check`
2. `npm run bump` (change le numéro de version : les téléphones verront « Nouvelle version »)
3. commit et push

**Le Worker (API)** — seulement quand `worker/` change :

```bash
cd worker
npm install
npx wrangler deploy
```

`worker/wrangler.toml` contient l'identifiant de votre espace KV (radio) ; il reste propre à votre dépôt (modèle : `worker/wrangler.toml.example`).

## Radio (mp3)

Les mp3 ne sont jamais envoyés sur GitHub (dossier `worker/musique/`, ignoré par git). Ils sont stockés dans Workers KV :
`cd worker && node radio-upload.mjs` (voir l'en-tête du fichier pour le nommage et les options).

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) : comment le code est organisé, règles, routes de l'API, tests.
- [`docs/MIGRATION.md`](docs/MIGRATION.md) : ce qui a changé par rapport à l'ancienne organisation.
- [`docs/OPTIMISATIONS.md`](docs/OPTIMISATIONS.md) : idées d'amélioration (non réalisées).
- [`docs/SPEC-ORIGINALE.md`](docs/SPEC-ORIGINALE.md) : description de départ du projet (pour mémoire).
