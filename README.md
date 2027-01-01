# Cubaterre (nom provisoire)

Jeu de construction par blocs, créatif, seul ou à plusieurs. Three.js + TypeScript, site statique.

- `npm install`, puis `npm run dev` pour développer.
- `npm run build` produit le site dans `dist/` (installable, jouable hors ligne).
- `npm run build:lien` produit la version de test en un seul fichier dans `dist-lien/`.
- `src/world.ts` : `World.apply()` est le seul point qui modifie un bloc. Les gestes du joueur sont `'local'`, ceux des autres `'remote'`.
- `src/terrain.ts` : relief déterministe à partir d'une graine et d'un type (`KINDS`). Le modifier change les mondes déjà créés. Un numéro partagé (`D482913`) contient la lettre du type et la graine.
- `src/storage.ts` : IndexedDB, plusieurs mondes ; pour chacun, graine + joueur + trains + blocs modifiés seulement. `src/worldsmenu.ts` : liste des mondes dans le menu.
- `src/blocks.ts` : registre des blocs. Ne jamais renuméroter les identifiants.
- `src/hotbar.ts` : barre de neuf cases (rangée avec le joueur, monde par monde) et bibliothèque. Pour proposer un nouveau bloc : l'ajouter à `BLOCKS`, puis à un onglet de `LIBRARY`, dans `src/blocks.ts`.
- Identifiants 35 à 70 : laine, béton et verre coloré, douze teintes chacun, dans l'ordre de `HUES`. 71 à 79 libres.
- `src/input.ts` : clavier, souris, tactile. `src/view.ts` et `src/mesher.ts` : affichage. `src/textures.ts` : textures dessinées par le code.

## Mise en ligne
Chaque envoi sur `main` construit le site et le publie sur GitHub Pages (`.github/workflows/deploy.yml`).
À régler une fois dans le dépôt : Settings > Pages > Source : « GitHub Actions ».
Les chemins sont relatifs, donc le nom du dépôt peut changer. `sw.js` est généré par `vite.config.ts` à partir de `sw.template.js`.

## Eau, TNT, personnage
- Une mer ou un lac percé par le fond se vide au-dessus du trou (`Fluid.drains`) ; une source posée seule par un joueur reste en place, pour les cascades.
- `src/fluid.ts` : écoulement (identifiant 13 = source, 16 à 22 = eau courante). À plusieurs, seul celui qui a provoqué l'écoulement le calcule.
- `src/tnt.ts` : charges allumées et explosions, dégâts appliqués via `World.apply()`. Force et mèche de chaque explosif : `BOMBS` dans `src/blocks.ts`. Une grosse explosion s'étale sur plusieurs images pour ne pas figer un téléphone.
- `src/drill.ts` : foreuse, galerie de 3 sur 3 (droite, en pente ou puits). Identifiants 200 à 202 : explosifs, 203 : foreuse, 204 à 209 libres.
- `src/look.ts` : apparences (personnages tout prêts, coiffures, tenues, accessoires), toutes originales et dessinées en boîtes. `src/character.ts` : écran « Mon personnage ». Le choix est gardé sur l'appareil (`cubaterre.personnage`) et vaut pour tous les mondes.
- `src/avatar.ts` : corps du personnage et animations ; `WorldView.follow()` gère les trois vues.

## À plusieurs
- `src/qr.ts` : QR code du lien de la partie, et lecture par la caméra (lecteur de l'appareil, sinon `jsqr`, chargé seulement au besoin).
- `src/party.ts` : lien avec une partie. Chaque geste est montré tout de suite, envoyé par paquets, puis confirmé ou refusé par le serveur, dont l'ordre fait foi. À chaque connexion, le monde d'ici est remis exactement comme celui du serveur.
- `src/rules.ts` : autorisations, auteur de chaque bloc et messages échangés. Partagé par le jeu et le serveur ; augmenter `PROTOCOL` si le format change.
- `src/mateview.ts` : les autres joueurs. `src/partypanel.ts` : messages tout prêts, joueurs, autorisations.
- `serveur/partie.ts` : Worker Cloudflare « cubaterre-parties », un Durable Object (SQLite) par partie, liaison `PARTIES`, classe `Partie`. `npm run build:serveur` donne `dist-serveur/partie.js`. Il n'est pas publié par GitHub : le déposer à la main, avant le site si `PROTOCOL` change. Un nouveau bloc avec plusieurs états (porte, lampe) demande aussi de le republier.
- Son adresse est `VITE_PARTIES_URL` dans `.env` ; vide, tout le jeu à plusieurs est masqué.
- Monde ouvert à plusieurs : la vraie version est sur le serveur, l'hôte en garde une copie sur son appareil. Un invité ne garde que la fiche de la partie (`room.guest`).
- Explosifs : celui qui allume une mèche calcule sa chute et creuse le cratère ; les autres voient la même mèche et l'explosion (message `lit`), puis reçoivent les blocs. Il faut l'autorisation de casser chez les autres (`mayBlast`).
- Trains : `src/railnet.ts`. Chaque convoi roule chez un seul joueur (`by`) et les autres rejouent son trajet le long de la voie avec 180 ms de retard (`Trains.follow`). Aux commandes (`drv`), personne ne peut lui prendre ni modifier son train. Chaque envoi compare les trains d'ici à ceux que le serveur connaît ; il est accepté ou refusé en entier.

## Annuler et rétablir
- `src/history.ts` : `world.history` garde en mémoire les 100 derniers coups (80 000 cases au plus), jusqu'au changement de monde ou à la fermeture. `World.apply()` y note chaque bloc.
- Un appel à `act()` = un coup, avec toutes ses suites. Ce qui écrit des blocs plus tard (mèche, eau) doit garder `history.step` et le remettre avec `history.within()`.
- Ce qui n'est pas un bloc s'ajoute au coup avec `history.also({ undo, redo })`, comme les voitures dans `src/trains.ts`.

## Rails et trains
- `src/rails.ts` : dix formes de rail (identifiants 23 à 32) et raccords automatiques, posés via `World.apply()`.
- `src/trains.ts` : convois qui suivent la voie, accrochage, conduite. Les voitures ne sont pas des blocs : elles sont sauvegardées sous la clé `trains`.
- `src/trainview.ts` : modèles de la locomotive et du wagon, flèche au sol devant un aiguillage.
- Rail turbo (identifiants 340 à 349, mêmes formes que 23 à 32) : posé par `placeRail(..., TURBO)` ou à la place d'un rail (`convertRail`). Chaque bloc parcouru ajoute `KICK` au carré de la vitesse, jusqu'à `TURBO_MAX` ; l'élan retombe ensuite de `COAST` par seconde. Au-delà de 13 blocs par seconde, `view.stream()` charge le terrain en avant du train, et `lookOut()` ralentit le train si ce terrain n'est pas encore affiché.
- Jonctions : aiguillage (identifiants 300 à 315, orientation et voie choisie comprises) et croisement (316) ; 317 à 339 libres pour les rails. `routesOf()` donne les voies d'une case, celle qui est choisie en premier.
- `Trains` note à chaque image les cases sous les trains (`locks`) : un aiguillage occupé ne bascule pas, un train venu de l'autre branche le met dans son sens, et un train s'arrête devant une jonction où un autre passe en travers.

## Formes
- `src/shapes.ts` : tout bloc qui ne remplit pas sa case (escalier, demi-bloc, barrière, portillon, porte, trappe, échelle) est une liste de boîtes en seizièmes de case. Dessin, icône, objet en main, collisions, visée et contour en découlent.
- Identifiants 80 à 180, orientation et état compris ; la suite est dans « Lumières et objets ». L'angle des escaliers et les raccords des barrières ne sont pas enregistrés : ils se déduisent des voisins.
- Nouvel objet (torche, lampe...) : identifiants et nom dans `src/blocks.ts` (`shaped`, avec `glow` s'il éclaire), une ligne `register` dans `src/shapes.ts`, puis `LIBRARY`. Si sa pose dépend du regard ou d'un mur, l'ajouter à `plan()`.
- Les morceaux sont en 16 bits et la couche de texture en 8 bits (256 au plus). Un identifiant inconnu, venu d'une version plus récente, est affiché comme de l'air mais reste dans la sauvegarde.

## Lumières et objets
- `src/objects.ts` : torche, bougies, feu de camp, cheminée et conduit, brasero, lampes, lampadaire, guirlande, blocs lumineux, lits, panneaux. Formes, pose (`planObject`), allumage (`flip`) et chute (`watchObjects`).
- Identifiants 181 à 198 et 210 à 296, état compris. Libres : 199, 297 à 299, 350 à 359 pour les rails, puis dès 571 (200 à 209 aux explosifs, 300 à 339 aux aiguillages). `TOGGLE` donne le même objet allumé ou éteint.
- Une lumière se règle dans `src/blocks.ts` : `glow`, `tint` (couleur dans `TINTS`) et `dim` (plus faible). `lightField` (`src/mesher.ts`) calcule l'éclairage d'un morceau pour un coût qui ne dépend presque pas du nombre de lampes. Comme avant, la lumière traverse les murs.
- Flammes : `glow: 2` sur une boîte, animée par le shader, donc sans calcul à chaque image. Fumée : douze feux au plus à la fois. Le feu ne brûle rien.
- Panneaux : le texte est dans `World.signs`, changé seulement par `World.write()`, et sauvegardé dans la fiche du monde (`signs`). `src/signview.ts` n'affiche que les 32 plus proches.

## Mécanismes et câbles
- `src/machines.ts` : formes, pose, chute et mouvements (identifiants 361 à 477, état compris ; 478 : outil Câble, jamais dans la grille). Le pont-levis, la barrière et l'ascenseur occupent toutes leurs cases dès la pose : bouger ne change que l'état de ces cases, donc rien ne leur barre la route et un visiteur peut s'en servir.
- `src/circuit.ts` : ce qui relie. Les câbles d'une commande sont rangés avec les textes des panneaux (`World.signs`, préfixe `WIRED`, positions relatives), donc sauvegardés, partagés et annulables sans rien de plus. Un objet suit la commande dès que l'une d'elles est active ; le bloc ET les attend toutes.
- Seul un changement « local » se propage : à plusieurs, celui qui actionne calcule toutes les suites. Ce qui revient tout seul (bouton, plaque, détecteur, sonnette, minuterie) est surveillé par tous, et repris après `GRACE` secondes si ce joueur est parti.
- Pendant une annulation (`history.replaying`), rien ne se propage : les suites sont déjà dans le coup.
- Ascenseur : un bouton l'appelle à son étage, un levier ou un bloc logique le fait monter puis descendre. Cages voisines de même hauteur : elles bougent ensemble.
- `src/cableview.ts` : câbles affichés avec l'outil en main, verts quand la commande est active.

## Construire plus facilement
- `src/pattern.ts` : formes, rotation, miroir, copie, sans jamais toucher au monde. `src/builder.ts` : outil en cours, points touchés, réglages ; `cells()` donne les cases de l'aperçu, `commit()` les écrit petit à petit, en un seul coup à annuler.
- `src/buildpanel.ts` : panneau « Construire » et barre de l'outil. `src/ghost.ts` : aperçu transparent. `src/models.ts` : modèles tout prêts, dessinés pour un joueur qui regarde vers +z.
- « Assécher » (`drain`) retire toute l'eau reliée à celle touchée, 60 000 cases au plus, ou une zone : du verre remplace alors l'eau au bord, pour retenir le reste. L'écoulement attend la fin (`Builder.drying`).
- « Combler » (`hollow`) remet le terrain d'origine (graine) dans les cases vidées qui se touchent, 60 000 par coup au plus. Il ne remplace aucun bloc présent et laisse le passage au-dessus des rails.
- Tout nouveau bloc orienté doit être ajouté à `FACED` (ou à `turnId`), sinon il ne suit pas une copie tournée ou le miroir.
- Limites : 24 000 cases par coup (`MOST`), 96 blocs entre deux points (`LONG`). Rien de nouveau pour le serveur : à plusieurs, chaque case suit les autorisations habituelles.
- « Mes modèles » : clé `modeles` de la base locale, commune à tous les mondes. Pas encore dans la sauvegarde en ligne.

## Carte en relief

Sous terre, la carte passe en mode « sous-sol » (`src/caves.ts`, bouton `#map-under`) : sol en transparence, tunnels creusés en clair, et la grotte du joueur (ou celles tout près, vues d'en haut). En mode surface, ce qui est enterré est repéré au sol juste au-dessus, avec une flèche vers le bas.

- `src/map.ts` : même scène et même moteur que le jeu, avec une autre caméra (`WorldView.mapMode`, `renderMap`). Le monde est en pause pendant qu'elle est ouverte, et l'image n'est redessinée que si quelque chose change.
- Un disque autour du point regardé, en carrés de plus en plus grands avec la distance. Près de la caméra : les morceaux du jeu, et ceux où le joueur a construit, faits par `meshChunk`. Plus loin : hauteur et couleur du dessus (`BLOCKS[id].color` ou moyenne de la texture), donc un nouveau bloc n'a rien à prévoir.
- Toucher la carte pose une épingle ; `Player.teleport()` cherche ensuite une place libre dans la colonne choisie (toit visé, sol, ou au-dessus de l'eau).
- Lieu remarquable (identifiant 360, `PLACE`) : son nom est dans `World.signs`, comme le texte d'un panneau. À l'ouverture, la carte cherche ces blocs dans `edits` et affiche leurs noms.
- La carte travaille sur sa propre copie de `World`, qui partage `edits` sans jamais les modifier.
- Les arbres lointains viennent des règles de `Terrain` (`sprouts`, `trunk`, `wooded`), les mêmes que `generate()`.

## Animaux et météo
- `src/animals.ts` : vaches, moutons, poules, poissons, chien et chat. `src/animalview.ts` les dessine (un seul objet par animal, pattes animées dans le shader). Les identifiants 479 à 484 ne servent qu'à la bibliothèque, jamais à la grille.
- Animaux sauvages : déduits de la graine, morceau par morceau. Ils ne sont pas sauvegardés, ne changent pas le relief, et quittent un morceau où l'on a changé plus de 24 cases.
- Animaux posés (120 au plus) : rangés dans `World.signs` à la hauteur `BEYOND` (1000), hors du monde : x est un numéro, z est l'auteur. Annuler, la sauvegarde et le mode à plusieurs marchent donc comme pour les panneaux.
- Déplacements : rien ne passe par le réseau. Chaque animal choisit un but d'après l'heure et son numéro, donc tous les appareils l'envoient au même endroit, à quelques pas près.
- Chien et chat suivent leur maître (celui qui les a posés), se téléportent s'ils sont trop loin, et s'assoient quand on les touche.
- `src/weather.ts` : pluie, neige, orage. En automatique, une tranche de cinq minutes tirée de la graine et de l'heure ; neige dans les pays froids, rien dans le désert. Le réglage appartient au monde (case 0, `SKY`, 0). La foudre et la neige ne changent aucun bloc.

## Meubles et jardin
- `src/home.ts` : formes, pose (`planHome`) et chute (`watchHome`) des meubles, fleurs, légumes et jeunes arbres. Identifiants 485 à 564, état compris.
- Table et canapés se raccordent à leurs voisins : rien n'est enregistré, le dessin se déduit des cases d'à côté.
- S'asseoir : `seat` dans `src/main.ts`. Les autres joueurs voient la pose grâce au drapeau 8 de `Place` et au siège qui est sous le personnage.
- `src/garden.ts` : ce qui pousse. Tirage au sort toutes les 4 secondes, deux fois plus rapide sous la pluie, seulement près des joueurs. Un légume ne fait que changer d'état ; un arbre pose de vrais blocs, rattachés au coup qui l'a planté.
- À plusieurs, un seul appareil fait pousser chaque plante (`Party.tends`). Un visiteur peut arroser et récolter, mais pas faire grandir un arbre.

## Monde « Récolte »

Un type de monde à part, à choisir à la création (lettre R). Tout s'y ramasse à la main, et on ne pose que ce qu'on a dans son sac. Les autres mondes gardent leurs blocs illimités.

- `src/harvest.ts` : ce que donne et coûte chaque bloc (`trade`), le sac (`Bag`), les recettes (`RECIPES`), le lait, la laine et les œufs. Le sac suit `World.apply` ; `World.freely` marque ce qui se fait tout seul (une plante pousse, une mèche brûle).
- `src/craft.ts` : la recette affichée en bas de la bibliothèque. Les recettes sans `hand` demandent un établi tout près.
- Minerais, fleurs et légumes sauvages : `Terrain.riches`.
- Annuler un coup reprend ce qu'il avait donné ; si c'est déjà dépensé, l'annulation est refusée.
- On y joue seul. La foreuse et les outils Vider, Aplanir et Combler n'y sont pas.
- Un nouveau bloc de la bibliothèque a besoin d'une recette ou d'un texte dans `WHERE`.

## Tourner
- `src/turn.ts` : objets concernés, et quart de tour d'un objet déjà posé (`quarter`). Un lit pivote autour de ses pieds. `spin` dans `src/main.ts` décale le regard au moment de poser.
- L'aperçu utilise `Ghost` en mode détaillé. Un nouvel objet orienté s'ajoute à `AHEAD`.

## Habitants
- `src/villagers.ts` : six métiers (identifiants 565 à 570, jamais dans la grille ; libres dès 571), 40 habitants au plus. `src/folkview.ts` les dessine avec les mêmes apparences que le personnage (`look.ts`), en un seul objet chacun.
- Rangés dans `World.signs` comme les animaux posés (mot `habitant`), donc sauvegardés, partagés et annulables. Une ancienne version du jeu les ignore.
- Toutes les 13 secondes environ, un habitant cherche les cases qu'il peut atteindre à pied (`reach`, un seul par image), puis choisit une promenade, un siège libre, ou un lit la nuit. Le tirage dépend de l'heure et de son numéro : même but sur tous les appareils.
- Il ouvre et referme les portes, hors de l'historique d'annulation, et depuis un seul appareil à plusieurs (`Party.tends`). Il n'ouvre pas les portillons, pour garder les animaux dans leur enclos. Il ne marche ni sur les légumes ni dans l'eau, et attend qu'un train soit passé.

## Sauvegarde en ligne
- `src/cloud.ts` rapproche les mondes de l'appareil et leur copie dans le Worker Cloudflare « sauvegarde », partagé avec d'autres applis. Son adresse publique est dans `.env` ; vide, la fonction est masquée. Aucun secret dans ce dépôt.
- Le joueur a un code (16 caractères, tiré au hasard). Sous ce code : le sommaire de ses mondes. Chaque monde est rangé sous un code calculé à partir du premier.
- Dans le Worker, la ligne `cubaterre` de `APPS` autorise le site et limite un monde à 3 Mo compressés. Si l'adresse du jeu change, ajouter la nouvelle à `origins`.
- Format d'un monde : `v: 1` pour le type « varie », `v: 2` avec `kind` pour les autres, afin qu'une ancienne version du jeu les refuse au lieu d'en changer le relief ; `v: 3` avec `signs` dès qu'un panneau est écrit, pour qu'elle n'en perde pas le texte.
- Deux appareils ont construit chacun de leur côté : les deux versions sont gardées, l'une sous le nom « … (copie) ».
- Le KV gratuit accepte 1 000 écritures par jour, toutes applis comprises : garder des envois espacés.
