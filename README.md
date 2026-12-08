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

## Ce qu'on peut faire

- Choisir une centrale de départ : Grand'Maison et Montézic (STEP EDF), Serre-Ponçon (lac),
  Génissiat (éclusée), André-Blondel (fil de l'eau), La Rance (marémotrice), Three Gorges,
  Itaipu, Bieudron (très haute chute), petite centrale.
- Tout modifier : niveaux, superficie de la retenue, conduite forcée (matériau, longueur,
  diamètre, nombre, temps de fermeture), groupes (turbine, nombre, ouverture, alternateur,
  transformateur), réseau.
- Cliquer sur chaque élément en 3D : fiche, avantages et inconvénients, caractéristiques,
  domaine d'emploi, courbe de rendement, calculs détaillés avec formules et sources.
- Voir les alertes : turbine hors de sa plage de chute, alternateur à la mauvaise vitesse ou
  fréquence, surcharge, cavitation, coup de bélier, pertes de charge, vieillissement du transformateur.
- Simuler dans le temps (heure par heure) : niveau de la retenue, puissance, pompage, marée,
  énergie, facteur de charge, recettes indicatives, eau déversée.
- Prévoir la maintenance selon le régime de fonctionnement.
- Comparer toutes les turbines de la bibliothèque sur le même site, avec l'abaque de choix
  (chute / débit par groupe) et la raison de chaque incompatibilité.
- Voir « où part l'énergie » : pertes de la conduite, de la turbine, de l'alternateur,
  du transformateur et de la ligne.
- Exporter la simulation heure par heure et tous les calculs en CSV (ouvrable dans Excel).
- Ouvrir directement une vue : `http://localhost:5173/?plant=grand-maison&select=turbine:1&lang=fr`
  (pratique pour une présentation).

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
| `src/scene/` | Scène 3D (Three.js), générée à partir des paramètres |
| `src/main.js` | Interface : panneaux, fiches, graphiques |
| `tests/` | Tests du moteur de calcul |
| `docs/CALCULS.md` | Toutes les formules expliquées, avec leurs hypothèses |

## Fiabilité des données

Les valeurs des centrales réelles sont des **approximations tirées de sources publiques**
(EDF, Wikipédia, publications techniques), citées dans chaque fiche. Les équipements marqués
« valeur typique » sont des ordres de grandeur à remplacer par des fiches constructeur
pour une étude réelle. Ce simulateur sert à comprendre et comparer, pas à dimensionner une
installation sans vérification par un ingénieur.
