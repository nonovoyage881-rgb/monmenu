# Ça mijote au robot

Application gratuite (PWA) de recettes Monsieur Cuisine, pour téléphone et tablette.
Adresse : https://nonovoyage881-rgb.github.io/monmenu/ca-mijote/

- 165 recettes de l'ebook (`data/ebook.js`)
- Mes recettes, photos, favoris et notes : enregistrés sur l'appareil (IndexedDB). Sauvegarde dans « Plus ».
- Fonctionne hors connexion après la première ouverture.

## Ajouter une recette « automatiquement » (pour Claude)

Ajouter un objet dans `recettes` de `ajouts.json`, puis committer et pousser. L'appli le récupère au lancement (ou avec ⟳).

```json
{
  "id": "c-tartiflette-legere",
  "t": "Tartiflette légère",
  "c": "plat",
  "pour": "4 personnes",
  "lvl": "Facile",
  "prep": 15, "cook": 35, "rest": 0,
  "temp": "Robot 100 °C + four 200 °C",
  "kcal": "420 kcal / part",
  "intro": "Une phrase qui donne envie.",
  "ing": ["800 g de pommes de terre", "1 oignon"],
  "st": ["Hachez l'oignon {5 s|vit. 5}.", "Cuisez {20 min|100 °C|vit. 1|↺}."],
  "tip": "Astuce facultative."
}
```

`c` : entree, plat, porc, sauce, dessert, boulange, noel, apero, express.
Réglages du robot entre accolades `{durée|température|vitesse|↺}` : un minuteur apparaît tout seul.

## Synchronisation entre appareils

`sync.js` synchronise recettes, photos, favoris et notes via Firebase Firestore (offre gratuite, API REST).
Renseigner `apiKey` et `projectId` dans `sync-config.js`. Règles Firestore :

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /espaces/{code}/items/{id} {
      allow read, write: if code.size() >= 24;
    }
  }
}
```
