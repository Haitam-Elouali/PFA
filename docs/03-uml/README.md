# Diagrammes UML — sources PlantUML

Tous les diagrammes sont fournis en **PlantUML** (`.puml`), conformément à la consigne. Le
dossier contient trois familles de diagrammes :

| Fichier | Diagramme | Objet |
| --- | --- | --- |
| [`cas-utilisation/`](./cas-utilisation) | Cas d'utilisation | six diagrammes, un par domaine : comptes et accès, gestion des besoins, gestion des dons, collecte / distribution / traçabilité, tableaux de bord et statistiques, historique / notifications / documents |
| [`diagramme_de_classes.puml`](./diagramme_de_classes.puml) | Classes | un seul diagramme : comptes et accès, besoins et dons, traçabilité et pilotage, énumérations |
| [`03-sequence.puml`](./03-sequence.puml) | Séquence | un seul scénario simple, de haut niveau : de la proposition d'un don à sa réception |
| [`png/`](./png) | Images | les huit diagrammes exportés en PNG |

Les sources des cas d'utilisation et du diagramme de classes proviennent du dossier fourni
`MadrassaSolidarite_Diagrammes_v2/sources/plantuml` ; les images PNG ont été régénérées à
partir de ces sources.

## Rendu

Les images sont déjà dans [`png/`](./png) : un fichier PNG par source, même nom que le fichier
`.puml`. Pour les régénérer :

```bash
java -jar plantuml.jar -charset UTF-8 -tpng -o docs/03-uml/png \
  docs/03-uml/*.puml docs/03-uml/cas-utilisation/*.puml
```

- VS Code : extension « PlantUML », `Alt + D`.
- En ligne : coller le contenu dans <https://www.plantuml.com/plantuml>.

Aucun Graphviz n'est requis pour ces diagrammes.

## Conventions

- Libellés métier en français.
- Les flèches vont toujours de l'acteur vers le cas d'utilisation.
- Le diagramme de classes est un modèle métier logique : les services et les énumérations ne
  sont pas des tables. `Affectation` conserve la quantité pour chaque couple don–besoin.
- Le refus et le retrait d'une proposition de don (statuts `REFUSE`, `RETIRE`) sont une
  extension proposée (F3.7), expliquée dans `DECISIONS_MODELE.md` du dossier fourni ; ils ne
  figurent pas encore dans les exigences F3.1–F3.6 du cahier des charges.
- Le scénario de séquence reste de haut niveau : quatre participants (deux acteurs,
  l'application, la base), sans détail technique des appels HTTP ni du SQL.
