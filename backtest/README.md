# Test du moteur sur des matchs réels

Ces scripts vérifient les probabilités de `app/src/main/assets/engine.js` sur des matchs déjà joués.

Données : [openfootball/football.json](https://github.com/openfootball/football.json) (scores à la mi-temps et en fin de match, 47 championnats, 2010 à 2026).

Méthode : pour chaque match, le moteur ne voit que ce qui était connu avant le coup d'envoi (10 derniers matchs de chaque équipe, jusqu'à 8 confrontations directes, moyennes du championnat sur les 600 matchs précédents). Les réglages sont choisis sur les saisons avant juillet 2019 et vérifiés sur les saisons suivantes, que le réglage n'a jamais vues.

## Résultats (36 624 matchs, juillet 2019 – mai 2026, 34 championnats)

Matchs avec au moins 3 confrontations directes (21 495 matchs), comparés à l'ancien calcul (confrontations seules) :

| Pronostic le plus probable correct | Ancien | Nouveau |
|---|---|---|
| 1 X 2 | 46,8 % | 52,5 % |
| Plus / moins de 2,5 buts | 53,6 % | 57,0 % |
| Les deux équipes marquent | 52,7 % | 57,4 % |
| Mi-temps la plus prolifique | 41,6 % | 47,9 % |

Quand le moteur annonce 70 % ou plus, l'issue arrive dans 80 % des cas (calibration).

## Relancer

```
git clone --depth 1 https://github.com/openfootball/football.json
python3 build.py football.json rows.json
node eval.js        # comparaison sur les saisons de test
node cal.js         # calibration par issue
node tune.js        # réglage sur les saisons d'entraînement
node summary.js     # taux de réussite
```
