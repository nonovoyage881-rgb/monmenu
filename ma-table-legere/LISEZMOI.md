# Recettes ajoutées à « Ma table légère »

L'application Android lit `ajouts.json` à l'ouverture. Ce dossier est public : n'y mettre que des recettes, jamais de donnée personnelle.

Pour ajouter une recette : l'ajouter dans `recettes`, déposer sa photo dans `photos/`, augmenter `version`, pousser sur `main`. Ne jamais retirer une recette ni changer son `id`, car elle peut être dans un menu enregistré.

- `id` : `n-` puis lettres minuscules, chiffres et tirets.
- `r` : repas parmi `pdj`, `dej`, `din`, ou `["de"]` pour un dessert.
- `a` : Air fryer, Monsieur Cuisine, Four, Plaque à gaz ou Sans cuisson. `t` : minutes. `tup` : 1 si le plat se transporte.
- `g` : poisson, volaille, porc, viande rouge, œuf, légumineuse ou végétal.
- `i` : `[aliment, grammes]` pour une portion de rééquilibrage, avec les noms exacts des aliments de l'application.
- `aliments` : nouvel aliment, `[kcal, protéines, sel, calcium mg, fibres, rayon, coefficient grande portion]` pour 100 g ; `prix` : `[grammes du paquet, euros]`.
- `ph` : nom de la photo (JPEG, 1000 px) commençant par `r-` ; `c` : auteur, licence et adresse. Changer le nom si la photo change.
