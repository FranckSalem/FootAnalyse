# Foot Analyse

Application Android d'analyse de matchs de football : confrontations directes, les deux équipes marquent (1re et 2e mi-temps), mi-temps la plus prolifique, cotes et valeur, bankroll, journal et combinés.

Compatible Android 13, 14, 15 et 16.

## Installer sur le téléphone

1. Sur le téléphone, ouvrez : https://github.com/FranckSalem/FootAnalyse/releases/latest/download/FootAnalyse.apk
2. Touchez le fichier téléchargé, puis autorisez l'installation depuis cette source si Android le demande.

Chaque modification envoyée sur `main` reconstruit l'APK automatiquement (onglet Actions). Les nouvelles versions s'installent par-dessus l'ancienne sans perdre le journal.

## Moteur d'analyse (version 2)

Le calcul (`app/src/main/assets/engine.js`) utilise la forme récente des deux équipes (attaque et défense, domicile et extérieur), corrige légèrement avec les confrontations directes, calcule les buts attendus par mi-temps, puis mélange avec les cotes sans la marge du bookmaker quand elles sont connues.

Il a été testé sur 36 624 matchs réels de 34 championnats (2019 à 2026) : voir `backtest/README.md`.
