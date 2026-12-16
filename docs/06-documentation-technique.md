# Documentation technique

## 1. Prérequis

- **Node.js 22 LTS** (`node`, `npm`) : runtime du serveur, des tests et du build du client.
- **PostgreSQL 16** accessible en local ou sur un serveur dédié, avec un rôle applicatif
  capable de créer ses tables (au premier démarrage).
- Un navigateur récent (Chrome, Edge, Firefox, Safari).
- Accès réseau pour les tuiles OpenStreetMap et les polices Google Fonts (facultatif).

## 2. Installation et exécution

```bash
npm install                 # dépendances
createdb madrassa           # une seule fois : base PostgreSQL 16
npm run dev                 # construit le client puis lance le serveur en surveillance
```

`npm run dev` exécute :

```bash
npm run build:client && node --watch --import tsx src/server/main.ts
```

Au démarrage, le serveur crée le schéma (`ensureSchema`) puis le jeu de démonstration
(`ensureSeed`) si la base est vide.

Le serveur affiche `MadrassaSolidarité — http://127.0.0.1:<port>`.

### Variables d'environnement

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `PORT` | `5173` | port d'écoute |
| `HOST` | `127.0.0.1` | interface d'écoute (ne pas exposer sans reverse proxy) |
| `DATABASE_URL` | `postgres://postgres:postgres@127.0.0.1:5432/madrassa` | connexion PostgreSQL |
| `DATABASE_POOL` | `20` | taille maximale du pool de connexions |
| `DATABASE_URL_SERVER` | `postgres://postgres:postgres@127.0.0.1:5432/postgres` | connexion d'administration utilisée par `tests/setup.ts` |
| `TEST_DATABASE` | `madrassa_test` | base jetable recréée à chaque exécution des tests |

### Scripts

| Commande | Effet |
| --- | --- |
| `npm run dev` | build du client + serveur en mode surveillance |
| `npm start` | serveur seul (client déjà construit) |
| `npm run build` | construit `public/build/main.js` et `main.css` avec Vite |
| `npm run typecheck` | `tsc --noEmit` sur `src`, `tests` et `scripts` |
| `npm test` | suite complète (69 tests, `node:test`) |
| `npm run icons` | régénère les icônes PWA dans `public/icons/` |

### Déploiement du prototype

L'application s'exécute sur un poste ou un petit serveur, avec PostgreSQL à côté, sans
conteneur ni service managé.

1. Installer Node.js 22 LTS et PostgreSQL 16, copier le projet, puis `npm ci`.
2. Créer la base et un rôle applicatif : `CREATE DATABASE madrassa;` (le schéma est créé au
   premier démarrage par `ensureSchema`).
3. Construire et démarrer : `npm run build` puis
   `DATABASE_URL=postgres://app:secret@127.0.0.1:5432/madrassa PORT=8080 HOST=127.0.0.1 npm start`.
4. Placer un reverse proxy HTTPS devant `127.0.0.1:8080` (Caddy, nginx). HTTPS est nécessaire
   pour installer la PWA et pour des cookies marqués `Secure`.
5. Sauvegarder avec `pg_dump --format=custom madrassa` (quotidien) et archiver les journaux de
   transactions pour une restauration à un instant précis.
6. Contrôler : `curl -I http://127.0.0.1:8080/` renvoie 200 et `/api/session` renvoie du JSON.
7. Superviser : service `systemd` avec `Restart=always`, journaux sur la sortie standard.

Exemple Caddy :

```
madrassa.exemple.ma {
  reverse_proxy 127.0.0.1:8080
}
```

La base de démonstration est créée automatiquement si la base est vide ; la supprimer et la
recréer (`DROP DATABASE madrassa; CREATE DATABASE madrassa;`) réinitialise les données sur un
environnement de démonstration.

## 3. Structure du projet

```
README.md                présentation, démarrage rapide, comptes de démonstration
src/shared/types.ts      types partagés, référentiels, libellés, helpers d'affichage
src/server/main.ts       démarrage (@hono/node-server), schéma, seed, écoute
src/server/db.ts         pool PostgreSQL, schéma, helper de requêtes, mappers, jeu de démonstration
src/server/auth.ts       argon2id, sessions, cookie, utilisateur courant
src/server/api.ts        routes, validation, règles métier, fichiers statiques
src/server/matching.ts   distance, scores, plan d'affectation (pur)
src/server/notifications.ts
src/server/documents.ts  reçus PDF, synthèse PDF, exports CSV
src/client/*.tsx         vues React + design system
src/client/style.css     charte complète
tests/*.test.ts          api, features, matching, rules
scripts/make-icons.ts    encodeur PNG + rasterisation de l'octogone
public/                  index.html, build/, manifest.webmanifest, sw.js, icons/
docs/                    livrables
```

## 4. Référence de l'API

Toutes les routes `/api/*` répondent en JSON, sauf les téléchargements (`application/pdf`,
`text/csv`). Les mutations exigent un en-tête `Origin` identique à l'hôte **et**
`Content-Type: application/json`.

### 4.1 Session et comptes

| Méthode | Route | Accès | Description |
| --- | --- | --- | --- |
| GET | `/api/referentials` | public | catégories, régions, actions |
| GET | `/api/session` | public | utilisateur courant ou `null` |
| POST | `/api/auth/register` | public | inscription donateur / établissement / association |
| POST | `/api/auth/login` | public | connexion, pose le cookie de session |
| POST | `/api/auth/logout` | public | révoque la session |
| GET | `/api/me` | connecté | profil courant |
| POST | `/api/me` | connecté | mise à jour du profil |
| GET | `/api/admin/users?status=` | admin | liste des comptes |
| POST | `/api/admin/users/:id/status` | admin | validation / refus / remise en attente |

### 4.2 Besoins

| Méthode | Route | Accès | Description |
| --- | --- | --- | --- |
| GET | `/api/needs?q=&region=&category=&status=&mine=1` | connecté | recherche filtrée (200 max) |
| POST | `/api/needs` | structure active | publication |
| PATCH | `/api/needs/:id` | propriétaire ou admin | modification |
| PATCH | `/api/needs/:id/status` | propriétaire ou admin | `ouverte`, `satisfaite`, `cloturee` |

### 4.3 Dons et cycle de vie

| Méthode | Route | Accès | Description |
| --- | --- | --- | --- |
| GET | `/api/donations?status=&category=&needId=&mine=1` | connecté, cloisonné | liste |
| POST | `/api/donations` | donateur actif | proposition |
| POST | `/api/donations/:id/action` | selon l'étape | `accepter` (structure), `refuser` (structure, F3.7), `retirer` (donateur, F3.7), `collecter` (admin), `distribuer` (admin) |
| POST | `/api/donations/:id/affectations` | admin | affectation quantitative à une demande (`needId`, `quantity`, `note`) |
| POST | `/api/affectations/:id/receive` | structure propriétaire du besoin | réception unique par affectation (`quantityReceived`, `note`) |
| GET | `/api/donations/:id/history` | parties prenantes | journal du don |
| GET | `/api/donations/:id/receipt` | parties prenantes, après réception | reçu PDF |
| GET | `/api/history` | connecté, cloisonné | journal global |
| GET | `/api/stats` | connecté, cloisonné | indicateurs et agrégats |

### 4.4 Modules complémentaires

| Méthode | Route | Accès | Description |
| --- | --- | --- | --- |
| GET | `/api/map?category=` | connecté | agrégats par région + coordonnées |
| GET | `/api/recommendations` | connecté | six demandes notées |
| GET | `/api/notifications` | connecté | notifications + compteur non lu |
| POST | `/api/notifications/read` | connecté | marque tout comme lu |
| GET | `/api/admin/allocations` | admin | prévisualisation du plan |
| POST | `/api/admin/allocations/apply` | admin | applique le plan |
| GET | `/api/reports/donations` | connecté, cloisonné | CSV des dons |
| GET | `/api/reports/synthesis?format=csv\|pdf` | connecté, cloisonné | synthèse |

### 4.5 Codes d'erreur

| Code | Signification |
| --- | --- |
| 400 | champ invalide, transition impossible, quantité incohérente |
| 401 | session absente ou expirée |
| 403 | rôle ou propriétaire non autorisé, origine refusée |
| 404 | ressource inexistante ou hors périmètre |
| 409 | doublon (e-mail) ou reçu demandé avant réception |
| 415 | `Content-Type` non JSON sur une mutation |
| 500 | erreur interne (journalisée côté serveur) |

Les messages d'erreur sont en français et destinés à l'utilisateur final.

## 5. Base de données

- PostgreSQL 16, pool de vingt connexions (`pg`), dates en `timestamptz` (UTC).
- Schéma créé au démarrage (`CREATE TABLE IF NOT EXISTS` + index) : `users`, `sessions`,
  `needs`, `donations`, `affectations`, `operations`, `notifications` (sept tables).
- Migrations idempotentes au démarrage pour les bases existantes : colonne
  `donations.accepted_quantity`, contraintes de statut (`refuse`, `retire`) et de type
  d'opération (`refus`, `retrait`).
- Contraintes déclaratives : clés étrangères, `UNIQUE` sur l'e-mail, `CHECK` sur les rôles,
  les statuts, les quantités strictement positives et la quantité acceptée comprise entre 1 et
  la quantité proposée.
- Le jeu de démonstration est inséré **une seule fois**, dans une base vide.
- Réinitialiser : `DROP DATABASE madrassa; CREATE DATABASE madrassa;` puis relancer.
- Sauvegarder : `pg_dump --format=custom madrassa`, archivage WAL pour un point de restauration.
- Une mutation sensible (acceptation d'un don, application du plan d'affectation) s'exécute dans
  une transaction (`withTransaction`), qui sélectionne automatiquement la même connexion pour
  les helpers appelés à l'intérieur.

Requête de contrôle utile :

```sql
SELECT d.id, d.item, d.quantity, d.accepted_quantity, d.status,
       n.title AS demande_cible, u.display_name AS donateur,
       (SELECT COALESCE(SUM(a.quantity), 0) FROM affectations a WHERE a.donation_id = d.id) AS affecte,
       (SELECT COALESCE(SUM(a.received_quantity), 0) FROM affectations a WHERE a.donation_id = d.id) AS recu
FROM donations d
LEFT JOIN needs n ON n.id = d.need_id
JOIN users u ON u.id = d.donor_id
ORDER BY d.created_at DESC;
```

## 6. Sécurité — implémentation

1. **Mots de passe** : `hash` / `verify` de `@node-rs/argon2` avec les paramètres argon2id
   (`memoryCost` 19 456, `timeCost` 2), jamais journalisés.
2. **Sessions** : jeton aléatoire de 64 caractères, table `sessions`, expiration 7 jours,
   cookie `HttpOnly; SameSite=Lax`, suppression à la déconnexion.
3. **CSRF** : middleware sur `/api/*` pour toute méthode non GET — `Origin` obligatoire et égal
   à l'hôte de l'URL de requête, `Content-Type` JSON obligatoire.
4. **Autorisations** : `requireUser`, `requireActive`, `requireAdmin` + vérification de
   propriété sur chaque ressource.
5. **Périmètres** : `needScope`, `donationScope`, `operationScope` appliqués aux listes, aux
   statistiques, aux exports et aux reçus.
6. **SQL** : aucune concaténation de valeur ; seules les clauses structurelles sont assemblées.
7. **XSS** : échappement HTML des chaînes utilisateur dans les infobulles de la carte ; React
   échappe le reste.
8. **Exports** : neutralisation des débuts de cellule `=`, `+`, `-`, `@`.
9. **Fichiers** : résolution puis vérification que le chemin reste dans `public/`.

## 7. Tests

```bash
npm test                                  # 69 tests, base PostgreSQL jetable
node --import tsx --import ./tests/setup.ts --test tests/matching.test.ts
node --import tsx --import ./tests/setup.ts --test --test-name-pattern "notifications" tests/features.test.ts
```

`tests/setup.ts` (préchargé par `--import`) recrée la base `madrassa_test` puis son schéma :
les tests n'écrivent jamais dans la base de développement. Détail dans [`07-rapport-de-tests.md`](./07-rapport-de-tests.md).

## 8. PWA et mobile

- `public/manifest.webmanifest` : nom, couleurs, icônes 192/512/maskable, raccourcis.
- `public/sw.js` : précache de la coquille, réseau d'abord pour `/build/*`, jamais de cache
  pour `/api/*`.
- `navigator.serviceWorker.register('/sw.js')` au chargement (`src/client/main.tsx`).
- Icônes générées sans dépendance par `scripts/make-icons.ts`.
- Installation et hors ligne nécessitent HTTPS (ou `localhost`).

## 9. Ajouter une fonctionnalité

1. Ajouter le type et les libellés dans `src/shared/types.ts`.
2. Si nécessaire, ajouter une table ou une colonne dans `src/server/db.ts` (idempotent).
3. Écrire la route dans `src/server/api.ts` : validation, `requireX`, requête préparée,
   périmètre.
4. Isoler la logique pure dans un module (`matching.ts`, `documents.ts`…) pour la tester sans
   HTTP.
5. Ajouter la vue dans `src/client/`, l'entrée dans `NAV` et `HEADERS` de `shell.tsx`.
6. Écrire les tests : cas nominal, refus, cloisonnement.
7. Mettre à jour `docs/06` et `docs/07`.

## 10. Limites techniques connues

- La coordination de la collecte et de la distribution par l'administrateur est numérique :
  le transport physique n'est pas modélisé et reste hors du périmètre de la version 3.2.
- Prototype **non hébergé publiquement** : aucune instance en ligne n'est maintenue, mais la
  procédure de déploiement (section 2) est documentée et reproductible.
- PostgreSQL **unique instance** : pas de réplication ni de bascule automatique dans ce
  prototype.
- Notifications **dans l'application** uniquement (pas d'e-mail ni de SMS).
- Pas de réinitialisation de mot de passe en libre-service.
- Pas de pièce jointe ni de photo du matériel.
- La carte dépend des tuiles OpenStreetMap.
- La base de démonstration vit dans PostgreSQL : chaque poste crée la sienne au premier
  démarrage.
