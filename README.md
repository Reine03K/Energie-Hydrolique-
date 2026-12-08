# Simulateur hydroélectrique 3D

Application web locale pour comprendre et simuler la production d'électricité hydraulique :
une centrale en 3D, des équipements réels interchangeables (turbines, alternateurs,
transformateurs, conduites) et des calculs physiques expliqués étape par étape.

*Local web app to understand and simulate hydropower: a 3D plant, swappable real equipment
and step-by-step explained physics. Interface in English by default, French included.*

## Lancer l'application

Prérequis : Node.js (déjà installé sur ce PC).

```powershell
npm install
npm run dev
```

Puis ouvrir http://localhost:5173 dans le navigateur.

Lancer les tests du moteur de calcul : `npm test` (16 tests, dont 5 de validation sur la
production annuelle réelle de Serre-Ponçon, Génissiat, La Rance, Three Gorges et Itaipu).

## Les pages

| Adresse | Page |
|---|---|
| `#/` | **Centrale** (accueil) : le chemin de l'eau en une coupe, de gauche à droite (retenue, conduite forcée, turbine, alternateur, transformateur, ligne). Une seule valeur par étape dans la bande numérotée en dessous ; survoler une étape la met en évidence, cliquer ouvre sa page équipement. Bouton **Réglages** pour les paramètres du site. |
| `#/3d` | **Vue 3D** : la centrale dans sa vallée (lac, barrage, conduite, usine, transformateurs, ligne), flux d'eau et d'électricité animés, paramètres et production. |
| `#/startup` | **Démarrage** : un groupe Francis en coupe, en grand, et les 7 manœuvres de démarrage dans l'ordre (remplissage de la conduite, vanne de tête, ouverture des directrices, montée en vitesse, excitation, synchronisation au synchronoscope, prise de charge). La caméra suit chaque étape, les valeurs (tr/min, Hz, kV, MW) sont celles de la centrale choisie. |
| `#/equipment/<élément>/<groupe>` | **Page équipement** (turbine, alternateur, transformateur, conduite, retenue, barrage, ligne) : grand modèle 3D en rotation, vue en coupe, jauges en direct, onglets Fiche / Calculs / Remplacer / Structure / Maintenance. L'onglet **Structure** permet de redimensionner la machine (diamètre de roue, chute de conception, calage, nombre de pôles, MVA, tensions) et compare avant / après ; un personnage de 1,75 m donne l'échelle. |
| `#/simulation` | **Simulation** heure par heure : la vue 3D, le relevé, le graphique et le curseur avancent ensemble (lecture ×1 à ×48). |
| `#/compare` | **Comparer** : abaque de choix des turbines et classement de toute la bibliothèque sur ce site. |

Raccourcis sur une page équipement : flèches gauche / droite pour passer à l'élément suivant,
Échap pour revenir à la centrale. On peut ouvrir directement une centrale et une langue :
`http://localhost:5173/?plant=grand-maison&lang=fr#/equipment/turbine/0`.

## Ce qu'on peut faire

- Choisir une centrale de départ : Grand'Maison et Montézic (STEP EDF), Serre-Ponçon (lac),
  Génissiat (éclusée), André-Blondel (fil de l'eau), La Rance (marémotrice), Three Gorges,
  Itaipu, Bieudron (très haute chute), petite centrale.
- Tout modifier : niveaux, superficie de la retenue, conduite forcée (matériau, longueur,
  diamètre, nombre, temps de fermeture), groupes (turbine, nombre, ouverture, alternateur,
  transformateur), réseau. Le paysage 3D suit : chute, taille du lac, longueur de conduite,
  nombre de groupes, niveau du lac.
- Remplacer un équipement depuis sa page : chaque élément de la bibliothèque est essayé à la
  place de l'actuel, avec l'écart de puissance livrée et la raison d'une incompatibilité.
- Voir les alertes : turbine hors de sa plage de chute, alternateur à la mauvaise vitesse ou
  fréquence, surcharge, cavitation, coup de bélier, pertes de charge, vieillissement du transformateur.
- Simuler dans le temps : niveau, puissance, pompage, marée, énergie, facteur de charge,
  recettes indicatives, eau déversée.
- Prévoir la maintenance selon le régime (calendrier sur 30 ans par groupe).
- Exporter la simulation heure par heure et tous les calculs en CSV (ouvrable dans Excel).

## Modèles 3D (Blender)

Les turbines Francis, Kaplan, Pelton, bulbe, l'alternateur et le transformateur sont modélisés
dans Blender par le script `blender/build_models.py` et exportés en glTF dans `public/models/`.
Pour les regénérer (après une modification du script) :

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3/blender.exe" -b --factory-startup --python blender/build_models.py -- public/models
```

Les pompes-turbines et Dériaz utilisent le modèle Francis, l'hélice le modèle Kaplan, la Turgo
le modèle Pelton. Crossflow et vis d'Archimède gardent une forme simple générée par le code.

## Organisation du code

| Dossier | Rôle |
|---|---|
| `src/engine/` | Moteur de calcul (JavaScript pur, testé) : hydraulique, turbines, électrique, temps, maintenance |
| `src/data/` | Bibliothèque d'équipements et centrales de départ, avec leurs sources |
| `src/i18n/` | Traductions. Ajouter une langue : copier `en.js`, traduire, l'ajouter dans `index.js` |
| `src/scene/` | 3D (Three.js) : `landscape.js` (vallée et centrale), `studio.js` (vue équipement), `assets.js`, `textures.js` |
| `src/views/` | Les quatre pages |
| `src/ui/` | Éléments d'interface communs : champs, fiches, calculs, graphiques, chaîne d'énergie |
| `src/app/` | État, routeur, formats |
| `tests/` | Tests du moteur de calcul |
| `docs/CALCULS.md` | Toutes les formules expliquées, avec leurs hypothèses |

## Fiabilité des données

Les valeurs des centrales réelles sont des **approximations tirées de sources publiques**
(EDF, Wikipédia, publications techniques), citées dans chaque fiche. Les équipements marqués
« valeur typique » sont des ordres de grandeur à remplacer par des fiches constructeur
pour une étude réelle. Ce simulateur sert à comprendre et comparer, pas à dimensionner une
installation sans vérification par un ingénieur.
