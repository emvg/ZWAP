<!-- Cahier des charges de départ, conservé tel quel pour mémoire (la réalité a depuis dépassé cette description). -->

# ZWAP : Appli de Padel et NCS

## 1. Description

ZWAP est une appli qui combine deux grands plaisirs de la vie : le Padel et les NCS.

Deux grandes fonctionalitées (faire défiler l'écran pour les trois ? gauche, centre et milieu ? OU trois bouttons ? Réfléchis et pense à une bonne UI)

1. Calcul des points gagnés à l'issue d'un match

- Soit juste en entrant les niveaux (P50, P100, etc) à l'aide d'un score affiché par défaut (P100) et qu'on peut agumenter facilement (par palier de 100) ou diminuer en P50 mais pas plus bas et le score l'app est capable de donner les points gagnés/perdus en cas de victoire/défaite. (je sais que le systeme de points classement va changer prochainement donc ceci doit être modulable. Pour l'instant la formule connue est 40 * (Resultat - E) + bonus, check cette fromule et si elle est valide, utilise la)

- Ou alors en cherchant des un tournoi et les profils associés (soit par id soit par nom) -> à implémenter plus tard, permetterait de donner les probas de gain contre chaque autre paire de la poule et les points perdus/gagnés associés

2. une petite banière en bas de l'écran qui permet de jouer un morceau NCS parmi les plus connus -> à implémenter plus tard
