# Diagrammes UML — sources PlantUML

Tous les diagrammes sont fournis en **PlantUML** (`.puml`), conformément à la consigne. Le
dossier contient trois familles de diagrammes :

| Fichier | Diagramme | Objet |
| --- | --- | --- |
| [`cas-utilisation/`](./cas-utilisation) | Cas d'utilisation | six diagrammes, un par domaine : comptes et accès, gestion des besoins, gestion des dons, collecte / distribution / traçabilité, tableaux de bord et statistiques, historique / notifications / documents |
| [`classes/`](./classes) | Classes | quatre figures lisibles : comptes et accès ; besoins, dons et affectations ; états et énumérations ; traçabilité, statistiques et documents |
| [`03-sequence.puml`](./03-sequence.puml) | Séquence | un seul scénario simple, de haut niveau : de la proposition d'un don à sa réception |
| [`png/`](./png) | Images | les onze diagrammes exportés en PNG |

Les sources des cas d'utilisation proviennent du dossier fourni
`MadrassaSolidarite_Diagrammes_v7/sources/plantuml` ; elles ont été simplifiées (sans
commentaires ni notes) et les images PNG ont été régénérées. Le diagramme de classes a été
découpé en quatre figures, sans commentaires ni accesseurs triviaux. Le scénario de séquence
a été harmonisé sur les mêmes responsabilités : le donateur propose, la structure accepte
tout ou partie, l'administrateur réalise l'affectation puis coordonne et enregistre la
collecte et la distribution, la structure destinataire confirme la réception de
l'affectation.

## Rendu

Les images sont déjà dans [`png/`](./png) : un fichier PNG par source, même nom que le fichier
`.puml`. Pour les régénérer :

```bash
java -jar plantuml.jar -charset UTF-8 -tpng -o docs/03-uml/png \
  docs/03-uml/*.puml docs/03-uml/cas-utilisation/*.puml docs/03-uml/classes/*.puml
```

- VS Code : extension « PlantUML », `Alt + D`.
- En ligne : coller le contenu dans <https://www.plantuml.com/plantuml>.

Aucun Graphviz n'est requis pour ces diagrammes.

## Conventions

- Libellés métier en français ; les trois rôles authentifiés héritent de l'acteur abstrait
  `Utilisateur authentifié`. Le `Visiteur` est non authentifié : il consulte les besoins en
  lecture seule et ne peut ni proposer de don ni modifier une donnée.
- La classe abstraite `Utilisateur` regroupe les comptes authentifiés ; le visiteur n'est pas
  une classe métier.
- Les flèches vont toujours de l'acteur vers le cas d'utilisation.
- Le diagramme de classes est un modèle métier logique : les services et les énumérations ne
  sont pas des tables. `Affectation` conserve la quantité pour chaque couple don–besoin,
  ainsi que la quantité reçue et la confirmation de réception.
- Le refus et le retrait d'une proposition de don (statuts `REFUSE`, `RETIRE`) sont la
  fonctionnalité facultative F3.7 du cahier des charges version 3.2 ; elle reste soumise à
  validation.
- La coordination de la collecte et de la distribution par l'administrateur est une
  coordination numérique ; le transport physique n'est pas modélisé. Les décisions à valider
  sont listées dans `DECISIONS_MODELE.md` du dossier fourni et dans la section 5.9 du cahier
  des charges.
- Le scénario de séquence reste de haut niveau : cinq participants (trois acteurs,
  l'application, la base), sans détail technique des appels HTTP ni du SQL.
