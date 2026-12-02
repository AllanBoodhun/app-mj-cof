---
type: consignes
---

# Consignes pour Claude (vault d'exemple)

Ce vault est fictif. Il suit la structure de l'application MJ COF.

- `Aventures/<aventure>/Séances/<NN> - <Titre>/Préparation.md` : écrite par le MJ, `#` = partie,
  `##` = scène, encadrés `> [!lire]`, `> [!pnj]`, `> [!secret]`, `> [!stats]`, `> [!rencontres]`,
  `> [!regle]` et `> [!hors-source]`.
- `Journal.md` : écrit par l'application seule, une ligne par note
  (`- HH:MM · <scène> · <texte> ^n<id>`).
- `Compte-rendu.md`, `Aventure.md`, `Personnages/`, `Lieux/`, `Factions/` : écrits par Claude.

## Rituel « clos la séance »

1. Lire `Journal.md` de la séance.
2. Écrire `Compte-rendu.md`.
3. Mettre à jour `## Dernier événement` et `## Fils en suspens` dans `Aventure.md`.
4. Créer les fiches des personnages récurrents dans `Personnages/`.
