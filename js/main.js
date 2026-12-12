// Point d'entrée : démarre chaque écran dans l'ordre. Les modules ne font rien à l'import, tout démarre ici.
import { init as initTabs } from "./tabs.js";
import { init as initPlayerTournamentList } from "./player/tournament-list.js";
import { init as initPlayerSearch } from "./player/search.js";
import { init as initPlayerFiche } from "./player/fiche.js";
import { init as initPlayerFavs } from "./player/favs.js";
import { init as initPlayerStats } from "./player/stats.js";
import { init as initTournaments } from "./tournaments.js";
import { init as initCalc } from "./calc.js";
import { init as initInstall } from "./install.js";
import { init as initRadio } from "./radio.js";
import { init as initSettings } from "./settings.js";
import { init as initUpdate } from "./update.js";
import { init as initRegisterSw } from "./register-sw.js";

initTabs();
initPlayerTournamentList();
initPlayerSearch();
initPlayerFiche();
initPlayerFavs();
initPlayerStats();
initTournaments();
initCalc();
initInstall();
initRadio();
initSettings();
initUpdate();
initRegisterSw();
