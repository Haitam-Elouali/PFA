# Diagrammes UML — sources PlantUML

Tous les diagrammes sont fournis en **PlantUML** (`.puml`). Le dossier contient quatre
familles de diagrammes :

| Fichier | Diagramme | Objet |
| --- | --- | --- |
| [`cas-utilisation/`](./cas-utilisation) | Cas d'utilisation | six diagrammes, un par domaine : comptes et accès, gestion des besoins, gestion des dons et affectations, collecte / distribution / traçabilité, tableaux de bord et statistiques, historique / notifications / documents |
| [`classes/`](./classes) | Classes | un seul diagramme métier complet : onze classes (comptes et rôles, dons, besoins, affectations, sessions, notifications, journal), sans classes techniques ni énumérations |
| [`03-sequence.puml`](./03-sequence.puml) | Séquence | scénario général en cinq participants : donateur, administrateur, structure bénéficiaire, responsable logistique et plateforme |
| [`04-etats-affectation.puml`](./04-etats-affectation.puml) | États | cycle de vie d'une affectation : huit états en français et transitions courtes |
| [`png/`](./png) | Images | les neuf diagrammes exportés en PNG |

Les sources des cas d'utilisation proviennent du dossier fourni
`MadrassaSolidarite_Diagrammes_v7/sources/plantuml` ; elles ont été alignées sur le modèle
définitif : affectation créée par l'administrateur (représentée une seule fois, dans UC03),
décision de la structure, collecte et distribution par le responsable logistique dans son
périmètre, réception unique par affectation, exports globaux réservés à l'administrateur.

Le diagramme de classes est un modèle métier unique de onze classes :
`Utilisateur` (abstraite), `Donateur`, `StructureBeneficiaire`, `ResponsableLogistique`,
`Administrateur`, `Don`, `Besoin`, `Affectation`, `Session`, `Notification` et
`EntreeJournal`. Les attributs `role`, `status`, `priority` et `category` sont typés `String` ;
aucune classe d'énumération ni classe de service n'y figure. `typeOrganisation` appartient à
`StructureBeneficiaire` et jamais à `Donateur`. Le visiteur n'est pas une classe persistante.

Le scénario de séquence présente un seul parcours nominal, sans base de données ni détail
technique. Le cycle de vie utilise uniquement des libellés métier français, sans note ni
identifiant interne.

## Rendu

Les images sont déjà dans [`png/`](./png) : un fichier PNG par source, même nom que le fichier
`.puml` (sauf `04-etats-affectation.puml` → `etats_affectation.png`). Pour les régénérer :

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
  les besoins et la carte en lecture seule et ne peut ni proposer de don ni modifier une
  donnée.
- La classe abstraite `Utilisateur` regroupe les comptes authentifiés ; le visiteur n'est pas
  une classe métier.
- Chaque acteur est relié à ses cas d'utilisation par une association simple (trait plein
  sans flèche). Un cas d'utilisation partagé est relié directement à chaque acteur concerné.
- Le diagramme de classes est un modèle métier : il ne contient ni service applicatif ni
  énumération. `Don` porte le besoin souhaité et la quantité retirée ; son statut global
  (calculé depuis ses affectations et la quantité disponible) est distinct du statut propre à
  chaque affectation. `Besoin` porte la priorité et son statut est calculé depuis les
  quantités réservées, engagées et réceptionnées. `Affectation` porte la quantité proposée,
  la quantité acceptée, la quantité reçue, son propre statut et ses dates.
- Une affectation est créée par l'administrateur (`en attente d'acceptation`), acceptée,
  refusée ou annulée, puis collectée, distribuée et réceptionnée une seule fois.
- Le besoin souhaité par le donateur reste une préférence : il ne crée ni réservation ni
  affectation.
- La coordination de la collecte et de la distribution par le responsable logistique est une
  coordination numérique limitée à son périmètre régional (vide = aucun accès, `national`
  explicite = toutes les régions) ; le transport physique n'est pas modélisé.
- `EntreeJournal` référence explicitement le don, le besoin, l'affectation et l'acteur ; le
  journal est en ajout seul et ne peut être ni modifié ni supprimé.
- Le scénario de séquence reste général : cinq participants (quatre acteurs et la plateforme
  MadrassaSolidarité), messages métier courts, sans base de données, sans fragment alternatif
  et sans détail technique.
- Le cycle de vie d'une affectation comporte huit états : en attente d'acceptation, acceptée,
  refusée, annulée, collecte en cours, distribuée, réception confirmée et réception partielle.
