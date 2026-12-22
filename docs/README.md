# MadrassaSolidarité — dossier de livrables

Projet de Fin d'Année (5IIR – DDSI) : plateforme numérique de gestion et de distribution
des dons de matériel scolaire.

Ce dossier rassemble les livrables documentaires demandés dans le sujet, en complément du
code source de la plateforme.

## Sommaire

| # | Livrable | Fichier |
| --- | --- | --- |
| 1 | Cahier des charges fonctionnel et technique (version 3.2) | [`01-cahier-des-charges.pdf`](./01-cahier-des-charges.pdf) — source [LaTeX](./01-cahier-des-charges.tex) |
| 2 | Conception et architecture logicielle | [`02-conception-architecture.md`](./02-conception-architecture.md) |
| 3 | Diagrammes UML et modèle de données (PlantUML) | [`03-uml/`](./03-uml/README.md) |
| 4 | Maquettes et charte des interfaces | [`04-maquettes.md`](./04-maquettes.md) |
| 5 | Guide utilisateur | [`05-guide-utilisateur.md`](./05-guide-utilisateur.md) |
| 6 | Documentation technique et référence d'API | [`06-documentation-technique.md`](./06-documentation-technique.md) |
| 7 | Rapport de tests | [`07-rapport-de-tests.md`](./07-rapport-de-tests.md) |
| 8 | Rapport final et scénario de démonstration | [`08-rapport-final.md`](./08-rapport-final.md) |
| 9 | Présentation de démonstration (plan de soutenance) | [`09-presentation.md`](./09-presentation.md) |
| 10 | Rapport de projet de fin d'année | [`10-rapport-pfa.pdf`](./10-rapport-pfa.pdf) — source [LaTeX](./10-rapport-pfa.tex) |

Livrables portés par le logiciel lui-même : code source documenté (voir le
[`README.md`](../README.md) à la racine), plateforme fonctionnelle, base de données de
démonstration. La procédure de déploiement du prototype est décrite dans
[`06-documentation-technique.md`](./06-documentation-technique.md), section 2.

## Rendre les diagrammes PlantUML

Les sources sont dans `docs/03-uml/` (un fichier `.puml` par diagramme ; le diagramme de
classes est découpé en quatre figures dans `docs/03-uml/classes/`) et les images exportées
dans `docs/03-uml/png/` (onze PNG). Trois façons de les afficher :

1. **VS Code** : installer l'extension « PlantUML » (`jebbs.plantuml`), puis
   `Alt + D` sur un fichier ouvert. L'extension peut fonctionner sans Java grâce au serveur
   distant, ou avec un JDK installé.
2. **JAR officiel** :
   ```bash
   java -jar plantuml.jar -tpng docs/03-uml/*.puml docs/03-uml/cas-utilisation/*.puml docs/03-uml/classes/*.puml
   ```
   (nécessite un JRE 8+ et Graphviz pour les diagrammes d'états/activités).
3. **Serveur public** : coller le contenu d'un `.puml` sur <https://www.plantuml.com/plantuml>.

## Lancer et vérifier la plateforme

```bash
npm install
createdb madrassa    # une seule fois : base PostgreSQL 16
npm run dev          # construit le client puis démarre le serveur (PORT, par défaut 5173)
npm test             # 69 tests automatisés (base PostgreSQL jetable)
npm run typecheck    # TypeScript strict, 0 erreur
npm run build        # public/build/main.js + main.css (Vite)
```

Comptes de démonstration (mot de passe entre parenthèses) :

| Rôle | Adresse |
| --- | --- |
| Administrateur | `admin@madrassa.ma` (`Admin1234`) |
| Établissement validé | `ecole@madrassa.ma` (`Structure1234`) |
| Association validée | `asso@madrassa.ma` (`Structure1234`) |
| Structure en attente | `attente@madrassa.ma` (`Structure1234`) |
| Donateur | `donateur@madrassa.ma` (`Donateur1234`) |

## Périmètre couvert

- **Modules obligatoires 1 à 5** du sujet : utilisateurs et rôles, besoins, dons, collecte et
  distribution, tableau de bord et statistiques.
- **Fonctionnalités complémentaires** (facultatives) : cartographie interactive,
  recommandation par proximité, notifications automatiques, reçus et rapports, application
  mobile (PWA), optimisation de l'affectation des dons.

## Limites connues du dépôt

- Aucune instance publique n'est maintenue : le prototype s'exécute en local ou sur un serveur
  via la procédure documentée (build, `npm start`, reverse proxy HTTPS).
- La carte consomme les tuiles d'OpenStreetMap : sans accès réseau le fond de carte reste
  vide, les cercles et les fiches régionales restent utilisables.
- Les diagrammes UML sont fournis en source PlantUML et exportés en PNG dans
  `docs/03-uml/png/` ; les images n'ont pas été relues une par une.
