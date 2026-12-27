# Diagrammes UML — sources PlantUML

Tous les diagrammes sont fournis en **PlantUML** (`.puml`), conformément à la consigne. Le
dossier contient trois familles de diagrammes :

| Fichier | Diagramme | Objet |
| --- | --- | --- |
| [`cas-utilisation/`](./cas-utilisation) | Cas d'utilisation | six diagrammes, un par domaine : comptes et accès, gestion des besoins, gestion des dons, collecte / distribution / traçabilité, tableaux de bord et statistiques, historique / notifications / documents |
| [`classes/`](./classes) | Classes | un seul diagramme complet : comptes et accès, besoins, dons et affectations, traçabilité, services et énumérations |
| [`03-sequence.puml`](./03-sequence.puml) | Séquence | un seul scénario simple, de haut niveau : de la proposition d'un don à sa réception |
| [`png/`](./png) | Images | les huit diagrammes exportés en PNG |

Les sources des cas d'utilisation proviennent du dossier fourni
`MadrassaSolidarite_Diagrammes_v7/sources/plantuml` ; elles ont été simplifiées (sans
commentaires ni notes, avec des liens directs lisibles) et les images PNG ont été
régénérées. Le diagramme de classes est un diagramme unique, sans paquetages, sans
commentaires ni accesseurs triviaux ; il montre les membres principaux et les
multiplicités, et les énumérations y figurent par leur nom. Le scénario de séquence a été
harmonisé sur les mêmes responsabilités : le donateur propose, la structure accepte tout ou
partie, l'administrateur réalise l'affectation, le responsable logistique coordonne et
enregistre la collecte et la distribution, la structure destinataire confirme la réception de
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

- Libellés métier en français ; chaque acteur (Visiteur, Donateur, Structure bénéficiaire,
  Responsable logistique, Administrateur) est relié directement à ses cas d'utilisation, sans
  acteur abstrait ni héritage entre acteurs. Le `Visiteur` est non authentifié : il consulte
  les besoins en lecture seule et ne peut ni proposer de don ni modifier une donnée.
- La classe abstraite `Utilisateur` regroupe les comptes authentifiés ; le visiteur n'est pas
  une classe métier.
- Chaque acteur est relié à ses cas d'utilisation par une association simple (trait plein
  sans flèche), conformément à UML ; un cas d'utilisation partagé est relié directement à
  chaque acteur concerné.
- Le diagramme de classes est présenté sans paquetages ; chaque association porte ses
  multiplicités, et le rôle de chaque association est décrit dans le rapport.
- Le diagramme de classes est un modèle métier logique : les services et les énumérations ne
  sont pas des tables. `Affectation` conserve la quantité pour chaque couple don–besoin,
  ainsi que la quantité reçue et la confirmation de réception.
- Le refus d'une proposition par la structure et le retrait par le donateur avant acceptation
  (statuts `REFUSE`, `RETIRE`) sont des transitions normales du cycle de vie.
- La coordination de la collecte et de la distribution par le responsable logistique est une
  coordination numérique ; le transport physique n'est pas modélisé.
- Le scénario de séquence reste de haut niveau : six participants (quatre acteurs,
  l'application, la base), sans détail technique des appels HTTP ni du SQL.
