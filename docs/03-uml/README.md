# Diagrammes UML — sources PlantUML

Tous les diagrammes sont fournis en **PlantUML** (`.puml`), conformément à la consigne. Le
dossier est volontairement réduit à trois familles de diagrammes, qui couvrent l'application
entière :

| Fichier | Diagramme | Objet |
| --- | --- | --- |
| [`cas-utilisation/`](./cas-utilisation) | Cas d'utilisation | douze diagrammes séparés, un par domaine fonctionnel : utilisateurs, besoins, dons, collecte et distribution, tableau de bord, puis une fonctionnalité complémentaire par diagramme (carte, recommandation, notifications, reçus et rapports, hors ligne, affectation, historique) |
| [`02-classes.puml`](./02-classes.puml) | Classes | un seul diagramme, en français : les entités, leurs attributs et leurs associations simples |
| [`03-sequence.puml`](./03-sequence.puml) | Séquence | un seul scénario simple, de haut niveau : de la proposition d'un don à sa réception |
| [`png/`](./png) | Images | les quatorze diagrammes exportés en PNG |

## Rendu

Les images sont déjà dans [`png/`](./png) : un fichier PNG par source, même nom que le titre
`@startuml`. Pour les régénérer :

```bash
java -jar plantuml.jar -charset UTF-8 -tpng -o docs/03-uml/png \
  docs/03-uml/*.puml docs/03-uml/cas-utilisation/*.puml
```

- VS Code : extension « PlantUML », `Alt + D`.
- En ligne : coller le contenu dans <https://www.plantuml.com/plantuml>.

Export réalisé avec PlantUML 1.2024.7 et un JRE 17 portable ; aucun Graphviz n'est requis pour
ces diagrammes. La syntaxe employée reste volontairement simple (`usecase`, `class`,
`participant`, liens `--`) pour un rendu fiable sur toutes les versions récentes.

## Conventions

- Libellés métier en français, identifiants techniques en anglais (comme le code).
- Les diagrammes de cas d'utilisation et de classes sont découpés par domaine fonctionnel
  (utilisateurs, besoins, dons, collecte et distribution, tableau de bord), sans étiquette de
  module. Chaque fonctionnalité complémentaire a son propre diagramme, son propre titre et
  ses propres cas d'utilisation.
- Les flèches vont toujours de l'acteur vers le cas d'utilisation.
- L'administrateur peut exécuter toutes les étapes d'un don (acceptation, collecte, distribution,
  réception), modifier l'état d'une demande, télécharger un reçu et exporter un rapport : il est
  relié à ces cas, comme le prévoit le contrôle de rôle du serveur.
- L'acteur `Utilisateur` est déclaré en premier et se place en haut à gauche de la colonne des
  acteurs, avant les acteurs qui héritent de lui (`Donateur`, `Structure`, `Administrateur`).
- Chaque cas d'utilisation correspond à une interface (un écran) de l'application : les actions
  d'un même écran sont regroupées dans un seul cas, et les acteurs reliés à un cas sont ceux que
  le serveur autorise. Aucun cas n'est dupliqué d'un diagramme à l'autre : l'affectation d'un
  don est le cas F4.2 (module 4), l'optimisation du plan est le cas F6.6 (diagramme ci-dessus).
- Les cinq modules du sujet sont couverts, fonctionnalité par fonctionnalité, y compris la
gestion des rôles et des autorisations (F1.4), la mise à jour du statut d'une demande (F2.4),
la gestion des quantités proposées et acceptées (F3.3) et la conservation de l'historique des
opérations (F4.4).
- Le diagramme de classes est écrit en français : noms de classes et d'attributs français.
  Les associations sont des liens simples (`--`), sans flèche ; seule l'héritage des trois
  profils (`Donateur`, `StructureBeneficiaire`, `Administrateur`) utilise une flèche (`--|>`).
- Le diagramme de classes est volontairement réduit : onze classes seulement, pour ne pas
  dupliquer les mêmes informations (le rôle reste un attribut de l'utilisateur, la réception
  est un type d'opération, le reçu et le rapport sont des méthodes).
- Le scénario de séquence reste de haut niveau : quatre participants (deux acteurs,
  l'application, la base), sans détail technique des appels HTTP ni du SQL.
- Le diagramme de classes reprend les colonnes des tables décrites dans
  [`../02-conception-architecture.md`](../02-conception-architecture.md).
