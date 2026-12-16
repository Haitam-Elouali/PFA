# MadrassaSolidarité

Plateforme web de centralisation des besoins en matériel scolaire et de suivi des dons, du
premier contact jusqu'à la confirmation de réception. Projet de fin d'année (PFA) — filière
5IIR DDSI.

## Ce que fait la plateforme

- **Structures bénéficiaires** (écoles, associations) : publication et mise à jour de demandes
  de matériel, acceptation tout ou partie d'une proposition, refus avant acceptation (F3.7),
  confirmation de réception par affectation, suivi de leurs statistiques.
- **Donateurs** : proposition de dons avec ou sans demande cible, retrait avant acceptation
  (F3.7), suivi, reçus PDF.
- **Administrateur** : validation des comptes structures, supervision globale, affectation
  quantitative des dons, coordination et enregistrement de la collecte et de la distribution,
  optimisation de l'affectation, exports CSV/PDF.

Fonctionnalités complémentaires livrées : carte interactive des besoins, recommandations notées,
notifications, reçus et rapports, PWA installable, optimisation de l'affectation.

## Technologies

| Brique | Choix | Pourquoi |
| --- | --- | --- |
| Runtime et serveur | **Node.js 22 LTS** | Support à long terme, écosystème standard, exécution TypeScript par `tsx` en développement comme en production |
| API HTTP | **Hono 4** | Routeur léger et typé, middlewares (session, CSRF, erreurs) simples, servi par `@hono/node-server` |
| Base de données | **PostgreSQL 16** | SGBD relationnel ACID : contraintes déclaratives, transactions, index partiels, sauvegarde à chaud et restauration à un instant précis |
| Construction du client | **Vite 6** | Rechargement à chaud en développement, build minifié en `public/build/main.js` et `main.css` |
| Tests et types | **`node:test` + `tsc`** | Tests et vérification de types dans la chaîne Node, sans runner supplémentaire |
| Interface | **React 19 + TypeScript strict** | Composants réutilisables, typage partagé client/serveur, écosystème stable |
| Graphiques | **Recharts 3** | Graphiques déclaratifs, accessibles, intégrés à React sans dépendance lourde |
| Cartographie | **Leaflet + OpenStreetMap** | Cartographie interactive sans clé d'API ni service payant |
| Documents | **pdf-lib** | Reçus et synthèses PDF sans binaire système (pas de navigateur headless) |
| Composants d'interaction | **Radix Dialog**, **lucide-react** | Accessibilité clavier/focus garantie, icônes cohérentes |
| Styles | **CSS maison** (variables, grille, responsive) | Identité « registre » (papier, encre, safran), polices Fraunces et Inter auto-hébergées, aucun framework utilitaire à surcharger |
| PWA | Manifeste + service worker maison | Installation mobile, coquille hors ligne, sans outil de build supplémentaire |

Détail et alternatives étudiées : [`docs/02-conception-architecture.md`](docs/02-conception-architecture.md).

## Démarrage rapide

Prérequis : [Node.js 22 LTS](https://nodejs.org) et un serveur [PostgreSQL 16](https://www.postgresql.org).

```bash
npm install
createdb madrassa                     # une seule fois
npm run dev                           # construit le client puis lance le serveur en surveillance
```

Le serveur affiche son adresse, par défaut `http://127.0.0.1:5173`. Le schéma (sept tables et
leurs index) et le jeu de démonstration sont créés automatiquement dans la base `madrassa` au
premier démarrage.

### Comptes de démonstration

| Rôle | Adresse | Mot de passe |
| --- | --- | --- |
| Administrateur | `admin@madrassa.ma` | `Admin1234` |
| École (structure validée) | `ecole@madrassa.ma` | `Structure1234` |
| Association (structure validée) | `asso@madrassa.ma` | `Structure1234` |
| Structure en attente | `attente@madrassa.ma` | `Structure1234` |
| Donateur | `donateur@madrassa.ma` | `Donateur1234` |

### Commandes

| Commande | Effet |
| --- | --- |
| `npm run dev` | build du client + serveur en surveillance |
| `npm run build` | construit `public/build/main.js` et `main.css` (Vite) |
| `npm start` | serveur seul (client déjà construit) |
| `npm test` | 69 tests sur une base PostgreSQL jetable |
| `npm run typecheck` | `tsc --noEmit` |

Variables : `DATABASE_URL` (`postgres://postgres:postgres@127.0.0.1:5432/madrassa`), `PORT`
(5173), `HOST` (127.0.0.1). Pour les tests : `DATABASE_URL_SERVER` et `TEST_DATABASE`
(`madrassa_test`).

## Organisation

```
src/shared/     types, référentiels et helpers partagés
src/server/     Hono sur Node : auth (argon2id), API, règles métier, PostgreSQL, documents, matching
src/client/     React : vues, design system, styles
tests/          api, features, matching, rules
public/         index.html, build/, manifeste, service worker, icônes
scripts/        génération des icônes PWA
docs/           livrables du PFA
```

## Documentation

| Document | Contenu |
| --- | --- |
| [Cahier des charges](docs/01-cahier-des-charges.pdf) | contexte, comparaison des solutions, technologies, sécurité, recette (source [LaTeX](docs/01-cahier-des-charges.tex)) |
| [Conception et architecture](docs/02-conception-architecture.md) | choix techniques justifiés, modèle de données, algorithmes |
| [Diagrammes UML](docs/03-uml/README.md) | cas d'utilisation par domaine fonctionnel, diagramme de classes, scénario du cycle d'un don |
| [Maquettes](docs/04-maquettes.md) | charte, écrans, principes de sobriété |
| [Guide utilisateur](docs/05-guide-utilisateur.md) | parcours par rôle |
| [Documentation technique](docs/06-documentation-technique.md) | installation, API, sécurité, déploiement |
| [Rapport de tests](docs/07-rapport-de-tests.md) | 69 cas, couverture, limites |
| [Rapport final](docs/08-rapport-final.md) | bilan, difficultés, perspectives |
| [Présentation de démonstration](docs/09-presentation.md) | plan de soutenance et scénario |

## Sécurité

Mots de passe argon2id, sessions serveur en cookie `HttpOnly`/`SameSite=Lax`, contrôle d'origine
et `Content-Type` JSON sur toute mutation, requêtes SQL préparées, cloisonnement des données par
identifiant de session, neutralisation des formules dans les exports, chemins statiques confinés
à `public/`.

## Licence

Projet pédagogique — usage académique.
