# Les calculs du simulateur, expliqués

Ce document suit le chemin de l'eau, de la retenue jusqu'au réseau. Chaque formule est
celle utilisée dans `src/engine/`. Les symboles : ρ masse volumique de l'eau (kg/m³),
g = 9,81 m/s², Q débit (m³/s), H chute (m), η rendement, P puissance (W).

## 1. La chute

**Chute brute** : `Hg = Z_amont − Z_aval`. C'est la différence d'altitude entre la surface de
la retenue et le niveau où l'eau ressort. Elle change dans le temps avec le niveau du lac
(ou de la mer, pour une marémotrice).

**Énergie stockée dans la retenue** : `E = ρ · g · V · H · η`, avec V le volume utile
(superficie × tranche entre niveau minimal et maximal). Hypothèse : retenue à bords
verticaux (la superficie ne change pas avec le niveau).

## 2. La conduite forcée

1. Vitesse : `v = (Q / N) / (π D² / 4)` pour N conduites de diamètre D.
2. Reynolds : `Re = v · D / ν` (ν viscosité, dépend de la température).
3. Coefficient de frottement λ, formule de **Swamee-Jain** (approximation explicite de Colebrook) :
   `λ = 0,25 / [log₁₀(ε / 3,7D + 5,74 / Re⁰·⁹)]²`, avec ε la rugosité du matériau.
4. Pertes de charge, **Darcy-Weisbach** : `Δh = (λ · L / D + ΣK) · v² / 2g`.
   ΣK regroupe les pertes singulières (grille, entrée, coudes, vannes).
5. **Chute nette** : `Hn = Hg − Δh`.

Comme le débit dépend de la chute nette et la chute nette du débit, le moteur itère jusqu'à
ce que les deux soient cohérents.

**Coup de bélier** : à la fermeture des vannes, la pression monte.
- Temps critique : `T_crit = 2L / a`, a célérité des ondes (≈ 1 100 m/s dans l'acier,
  ≈ 300 m/s dans le PEHD).
- Fermeture rapide (`T_c ≤ T_crit`), **Joukowsky** : `ΔH = a · v / g`.
- Fermeture lente, **Michaud** : `ΔH = 2 L v / (g · T_c)`.
- Alerte si `Hg + ΔH` dépasse la pression de calcul de la conduite.

## 3. Le débit d'un groupe

`Qᵢ = a · Q_r · √(Hn / H_r)` : a est l'ouverture (1 = débit nominal), Q_r le débit nominal et
H_r la chute nominale de la machine. Le débit nominal se déduit de la plaque signalétique :
`Q_r = P_r / (ρ · g · H_r · η_max)`.

- Sous l'**ouverture minimale stable** (35 % pour une Francis, 10 % pour une Pelton…), le groupe s'arrête.
- **Régulateur de puissance** : si l'eau permettrait de dépasser la puissance nominale,
  l'ouverture est réduite automatiquement, comme sur une vraie machine.
- **Fil de l'eau** : si la rivière n'apporte pas assez, toutes les ouvertures sont réduites.

## 4. La turbine

**Rendement** : `η_t = η_max · f(a) · g(h)` avec `h = Hn / H_r`.
- `f(a) = 1 − k · (a − a_opt)²` : k vaut `kLow` sous l'optimum et `kHigh` au-dessus.
- `g(h) = 1 − k_h · (h − 1)²` : pénalité quand la chute s'éloigne de la chute nominale.

| Famille | a_opt | kLow | kHigh | k_h | a_min |
|---|---|---|---|---|---|
| Francis | 0,85 | 1,2 | 1,5 | 0,6 | 0,35 |
| Pompe-turbine | 0,85 | 1,4 | 1,6 | 0,7 | 0,45 |
| Kaplan | 0,75 | 0,35 | 0,8 | 0,4 | 0,20 |
| Bulbe | 0,80 | 0,4 | 0,9 | 0,35 | 0,25 |
| Hélice fixe | 0,95 | 2,5 | 2,5 | 0,8 | 0,70 |
| Dériaz | 0,80 | 0,5 | 1,0 | 0,4 | 0,25 |
| Pelton | 0,70 | 0,25 | 0,6 | 0,8 | 0,10 |
| Turgo | 0,75 | 0,4 | 0,8 | 0,8 | 0,20 |
| Crossflow | 0,70 | 0,3 | 0,6 | 0,6 | 0,15 |
| Vis d'Archimède | 0,80 | 0,25 | 0,5 | 0,3 | 0,15 |

Ces paramètres reproduisent la **forme connue** des courbes : Kaplan et Pelton gardent un bon
rendement à charge partielle, la Francis chute plus vite, l'hélice fixe s'effondre (voir USBR
EM 20 et Britannica dans les sources). Ce n'est pas la colline de rendement d'une machine
précise : une vraie étude utiliserait la courbe du constructeur.

**Puissances** : `P_hyd = ρ · g · Qᵢ · Hn`, puis `P_arbre = η_t · P_hyd`.

**Vitesse spécifique** (unités métriques, P en kW) : `n_s = n · √P / H^1,25`.
Pour une Pelton, P est la puissance par injecteur. Elle sert à reconnaître la famille adaptée :
Pelton < 70, Francis 50 à 400, Kaplan et bulbe > 300.

**Cavitation (Thoma)** : `σ = (H_atm − H_v − H_s) / Hn`, avec H_atm la pression atmosphérique
à l'altitude du site, H_v la pression de vapeur (dépend de la température) et H_s le calage
de la roue par rapport au niveau aval (négatif = sous l'eau). σ critique (guide ESHA) :
Francis `7,54·10⁻⁵ · n_s^1,41`, Kaplan/bulbe `6,40·10⁻⁵ · n_s^1,46`. Si σ < σ critique : alerte.

**Vitesse d'emballement** : `n_r ≈ k_r · n · √(Hn / H_r)`, k_r ≈ 1,8 (Francis), 1,85 (Pelton), 2,8 (Kaplan).

## 5. L'alternateur

- **Vitesse synchrone** : `n = 120 · f / p` (p nombre de pôles). La turbine et l'alternateur
  doivent tourner à la même vitesse (ou via un multiplicateur pour les petites machines).
  Sinon : alerte d'incompatibilité.
- **Fréquence** : un alternateur 60 Hz ne peut pas être couplé à un réseau 50 Hz.
- **Pertes** : 35 % fixes (fer, frottements, excitation) et 65 % variables (cuivre),
  proportionnelles au carré de la charge : `P_el = P_arbre − (P_fix + P_var · x²)`.
- **Limite** : `P ≤ S · cos φ`. Au-delà, la puissance est écrêtée.

## 6. Le transformateur élévateur

- **Pertes** : `P_pertes = P₀ + P_k · K²`, K taux de charge (puissance apparente / puissance nominale).
- **Point chaud (IEC 60076-7)** : `θ_h = θ_a + 52 · [(1 + 6K²) / 7]^0,8 + 26 · K^1,3`
  (valeurs de 98 °C à charge nominale et 20 °C d'ambiance).
- **Vieillissement** : `V = 2^((θ_h − 98) / 6)`. Durée de vie normale de l'isolation :
  180 000 h à V = 1.

## 7. La ligne

`I = P / (√3 · U · cos φ · N)` et `P_pertes = N · 3 · R · L · I²`, avec N circuits en parallèle
(par défaut, assez de circuits pour une charge typique par niveau de tension).

**Rendement global** : `η = P_réseau / (ρ · g · Q · Hg)`.

## 8. La simulation dans le temps

Pas de temps d'une heure. À chaque heure :
1. Le débit entrant suit une moyenne avec variation saisonnière et journalière.
2. La stratégie fixe les ouvertures : en base, éclusée (pleine ouverture de 7 à 11 h et de
   17 à 21 h ; en heures creuses, on garde juste l'eau nécessaire pour être plein à la pointe
   suivante et on turbine le reste au lieu de le déverser), suivi de la rivière,
   STEP (pompage de 0 h à 6 h, turbinage en pointe) ou marée (turbinage au jusant quand
   la chute dépasse 3 m, arrêt sous 1 m).
3. Bilan de la retenue : `ΔV = (Q_entrant + Q_pompé + Q_vannes − Q_turbiné) · Δt`.
   Au-dessus du niveau maximal, l'eau est déversée (perdue). Au niveau minimal, on arrête.
4. Pompage : `Q = P_pompe · η_pompe / (ρ · g · H)`.

Rendement du cycle STEP : énergie produite par m³ divisée par l'énergie consommée par m³ pompé.

## 9. La maintenance

Heures équivalentes : `HE = heures · sollicitation + démarrages · heures_par_démarrage`.
La sollicitation vaut 1 au point optimal et augmente quand on s'éloigne de l'ouverture
optimale (`+2 · |a − a_opt|`), en cavitation (+1,5), en surcharge (+0,5). Les intervalles
(inspection, réparation de roue, révision générale) sont des ordres de grandeur par famille,
à remplacer par le plan de maintenance du constructeur.

## 10. Validation sur des centrales réelles

`tests/validation.test.js` simule une année complète et compare la production à la valeur publiée :

| Centrale | Publiée | Simulée (v1) |
|---|---|---|
| Serre-Ponçon | ≈ 700 GWh | ≈ 860 GWh |
| Génissiat | ≈ 1 700 GWh | ≈ 1 500 GWh |
| La Rance | ≈ 500 GWh | ≈ 620 GWh |
| Three Gorges | ≈ 85 à 112 TWh | ≈ 86 TWh |
| Itaipu | ≈ 75 à 103 TWh | ≈ 100 TWh |

Les écarts (jusqu'à environ 25 %) viennent des débits entrants simplifiés et des règles
d'exploitation, pas des formules : une erreur de formule donnerait un facteur 2 ou 10.

## Limites connues (prochaines étapes)

- Courbes de rendement génériques par famille, pas des collines constructeurs.
- Retenue à superficie constante.
- Régime permanent heure par heure : pas de dynamique rapide (régulation de fréquence, oscillations de cheminée d'équilibre).
- Le génie civil et les coûts d'investissement ne sont pas encore modélisés.
