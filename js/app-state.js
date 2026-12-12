// État partagé entre plusieurs écrans (une seule instance, importée là où il faut).
// Les variables propres à un seul écran restent dans le module de cet écran.
export const app = {
  player: null, // joueur choisi dans l'onglet Joueur : { id, nom } (null = aucun)
  tournamentResult: null, // dernier résultat de tournoi affiché (null = rien d'affiché)
  searchRun: 0, // numéro de la recherche de tournoi en cours (sert à ignorer les réponses périmées)
  playerTournaments: [], // liste des tournois du joueur choisi
  period: "cours", // filtre actif de cette liste : "cours" | "venir" | "passe"
  briefCache: null, // cache local des résumés de tournois (chargé à la demande)
  playerCache: null, // cache local des fiches joueurs (chargé à la demande)
  ignoreNextPop: false, // vrai quand on referme une fenêtre par code : le prochain « retour » doit être ignoré
  statsPlayer: null, // joueur choisi dont le bouton « statistiques » est prêt
  allTournaments: null, // liste de l'onglet Tournois (null = pas encore chargée)
  radioControls: null, // commandes de la radio, utilisées par les réglages
};
