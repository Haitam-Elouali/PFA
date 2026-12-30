# Conception et architecture logicielle

## 1. Vue d'ensemble

L'application suit une architecture **trois couches** exécutée par un seul processus :

```
Navigateur (React 19 + Leaflet + Recharts)
        │  fetch JSON / téléchargements PDF-CSV
        ▼
Serveur HTTP Hono (Node.js 22, @hono/node-server) ── session, origine, contenu
        │
        ├── Règles métier (api.ts, matching.ts, documents.ts, notifications.ts)
        ▼
PostgreSQL 16 (pool pg, transactions, contraintes déclaratives, trigger append-only)
```

- Le **client** est une application React compilée par `Vite 6` en un fichier JS et un fichier
  CSS. Aucun routeur côté client : une barre latérale change la vue affichée.
- Le **serveur** expose une API JSON sous `/api/*` et sert les fichiers statiques de `public/`.
- La **base** est un serveur PostgreSQL 16 : le schéma (sept tables, index, contraintes,
  trigger) et le jeu de démonstration sont créés au premier démarrage. Les migrations
  idempotentes (`MIGRATIONS` dans `db.ts`) mettent à niveau une base existante sans perte.

## 2. Justification des choix techniques

| Choix | Rôle | Justification |
| --- | --- | --- |
| **Node.js 22 LTS** | runtime du serveur, des tests et des scripts | version supportée à long terme ; le TypeScript est exécuté par `tsx` |
| **Hono** | routeur HTTP | API légère et typée, middlewares composables (session, origine, contenu), erreurs centralisées |
| **PostgreSQL 16** | base de données | contraintes déclaratives, transactions, verrous `FOR UPDATE`, trigger, index |
| **Vite 6** | build du client | sortie minifiée en deux fichiers |
| **React 19** | interface | rendu déclaratif, état local suffisant pour des écrans autonomes |
| **Radix UI Dialog** | modales | accessibilité native : piège de focus, fermeture par `Échap` |
| **Recharts** | graphique | graphique en barres réactif et léger |
| **lucide-react** | iconographie | jeu d'icônes cohérent |
| **Leaflet + OpenStreetMap** | carte | bibliothèque libre, sans clé d'API |
| **pdf-lib** | reçus et rapports PDF | génération 100 % JavaScript, sans service externe |
| **CSS maison à jetons** | design system | identité visuelle propre, sans classes utilitaires génériques |
| **node:test + tsx** | tests | lanceur natif de Node 22, sans framework supplémentaire |

## 3. Modèle de données (sept tables)

Les quantités sont des entiers contrôlés par `CHECK`, les identifiants des `bigint` générés par
identité, les dates des `timestamptz` (UTC) lues en millisecondes par l'API. Les catégories
(six) et les régions (douze) sont des référentiels fermés définis dans
`src/shared/types.ts`, validés à l'écriture avant insertion.

### 3.1 `users`

`id` (PK), `role` (`admin` \| `logistique` \| `donateur` \| `structure`), `org_type`
(`etablissement` \| `association`, structures seulement), `display_name`, `organisation`,
`email` (unique), `password_hash` (argon2id), `phone`, `region`, `city`,
`perimetre` (TEXT, défaut vide : régions séparées par des virgules ou valeur explicite
`national`), `status` (`actif` \| `en_attente` \| `refuse`), `created_at`.

Le type de structure n'est porté que par `org_type` pour une structure. Le donateur n'a pas
d'attribut `typeStructure` : le formulaire accepte un donateur particulier ou une entreprise
via le champ libre `organisation`.

### 3.2 `sessions`

`token` (PK, 64 caractères aléatoires), `user_id` → `users.id` (`ON DELETE CASCADE`),
`created_at`, `expires_at` (7 jours). La déconnexion supprime la ligne.

### 3.3 `needs`

`id` (PK), `owner_id` → `users.id`, `title`, `description`, `category_id`, `quantity` (> 0),
`region`, `city`, `priority` (`basse` \| `normale` \| `haute` \| `urgente`), `status`
(`ouverte` \| `satisfaite` \| `cloturee`), `created_at`, `updated_at`.

Les quantités **engagées** et **reçues** ne sont pas stockées : elles sont calculées par
sous-requête (`NEED_SELECT`) depuis les affectations. `satisfaite` est calculé lorsque les
quantités engagées valides couvrent la quantité demandée ; `cloturee` est un choix de la
structure propriétaire.

### 3.4 `donations`

`id` (PK), `donor_id` → `users.id`, `need_id` → `needs.id` (`NULL` si aucune demande
souhaitée, `ON DELETE SET NULL` : simple préférence F3.2), `category_id`, `item`, `quantity`
(quantité proposée > 0), `withdrawn_quantity` (défaut 0, `0..quantity`), `note`, `created_at`,
`updated_at`.

Le statut global n'est **pas stocké** : il est calculé depuis les affectations et la quantité
disponible (`computeDonationStatus`, `applyDonationTotals`).

### 3.5 `affectations`

`id` (PK), `donation_id` → `donations.id` (`ON DELETE RESTRICT`), `need_id` → `needs.id`
(`ON DELETE RESTRICT`), `quantity_proposed` (> 0), `quantity_accepted` (`NULL` ou
`1..quantity_proposed`), `quantity_received` (`NULL` ou `0..quantity_accepted`), `status`
(huit valeurs), `note`, `admin_id` → `users.id` (`ON DELETE RESTRICT`), `date_acceptation`,
`date_collecte`, `date_distribution`, `date_reception`, `note_reception`, `created_at`.

Statuts : `en_attente_acceptation`, `acceptee`, `refusee`, `en_cours_collecte`, `distribuee`,
`reception_confirmee`, `reception_partielle`, `annulee`. Une affectation lie un seul don à un
seul besoin et porte son propre statut ; un don peut être réparti entre plusieurs besoins et un
besoin recevoir plusieurs dons.

### 3.6 `operations` (journal append-only)

`id` (PK), `donation_id` → `donations.id` (`ON DELETE RESTRICT`), `need_id` → `needs.id`
(`ON DELETE RESTRICT`), `affectation_id` → `affectations.id` (`ON DELETE RESTRICT`),
`type` (`proposition`, `affectation`, `acceptation`, `refus`, `annulation`, `retrait`,
`collecte`, `distribution`, `reception`, `compte`), `actor_id` → `users.id`
(`ON DELETE RESTRICT`), `location`, `note`, `created_at`.

Un déclencheur SQL `operations_append_only` (BEFORE UPDATE OR DELETE) refuse toute
modification et toute suppression : le journal ne peut pas être réécrit par l'application.
Les clés étrangères en `RESTRICT` empêchent la suppression physique d'un compte, d'un don,
d'un besoin ou d'une affectation référencés ; l'archivage passe par les statuts.

### 3.7 `notifications`

`id` (PK), `user_id` → `users.id` (`ON DELETE CASCADE`), `kind`, `title`, `body`, `link`,
`read_at`, `created_at`. Notifications internes uniquement, sans e-mail.

### 3.8 Index

`users(status, role)`, `sessions(user_id)`, `needs(owner_id)`, `needs(region, category_id,
status)`, `donations(need_id)`, `donations(donor_id)`, `affectations(donation_id)`,
`affectations(need_id)`, `affectations(status)`, `operations(donation_id)`,
`operations(created_at DESC)`, `notifications(user_id, created_at DESC)`.

## 4. Quantités et cycle de vie

### 4.1 Quantités calculées côté serveur

Pour un don :

```
réservée    = somme des quantité_proposée des affectations en_attente_acceptation
engagée     = somme des quantité_acceptée des affectations acceptee, en_cours_collecte,
              distribuee, reception_confirmee, reception_partielle
distribuée  = somme des quantité_acceptée des affectations avec date_distribution
réceptionnée= somme des quantité_received des affectations avec date_reception
disponible  = proposée − retirée − réservée − engagée   (jamais négative)
```

Pour un besoin :

```
engagée     = somme des quantité_acceptée des affectations valides
réservée    = somme des quantité_proposée des affectations en attente
reste à couvrir = demandée − engagée
capacité disponible pour une nouvelle affectation = demandée − engagée − réservée
```

Distinguer le **reste à couvrir** (couverture) de la **capacité disponible** (plafond d'une
nouvelle affectation) : l'optimiseur et la route de création utilisent la seconde.

### 4.2 Statut global du don (neuf valeurs)

`propose`, `en_attente_acceptation`, `accepte`, `en_cours_collecte`, `distribue`,
`reception_partielle`, `receptionne`, `refuse`, `retire`.

- `retire` : toute la quantité proposée a été retirée, aucune affectation active.
- `refuse` : au moins un refus, aucune affectation active, des unités libres restent
  disponibles et réaffectables.
- `receptionne` : toutes les affectations actives sont réceptionnées en totalité, aucune unité
  disponible ni réservée ne reste. Une partie seulement reçue avec du disponible ou une autre
  affectation en cours donne `reception_partielle`.
- Un refus ou une annulation ne concernent qu'une affectation : les quantités libérées
  redeviennent disponibles et l'optimiseur les propose de nouveau.

### 4.3 Transitions de l'affectation

| Transition | Acteur | Condition côté serveur |
| --- | --- | --- |
| Création → `en_attente_acceptation` | Administrateur | Don disponible, besoin `ouverte` de même catégorie, structure validée, plafonds don et besoin respectés ; verrous `FOR UPDATE` |
| En attente → `acceptee` | Structure propriétaire du besoin | Quantité acceptée entre 1 et la quantité proposée ; reliquat libéré ; besoin recalculé |
| En attente → `refusee` | Structure propriétaire du besoin | Décision unique ; quantité proposée libérée |
| En attente → `annulee` | Administrateur | Aucune décision encore prise ; quantité libérée |
| Acceptée → `en_cours_collecte` | Responsable logistique | Région du besoin dans le périmètre ; lieu obligatoire |
| En cours de collecte → `distribuee` | Responsable logistique | Collecte enregistrée ; région dans le périmètre |
| Distribuée → `reception_confirmee` / `reception_partielle` | Structure propriétaire du besoin | Réception unique, quantité entre 0 et la quantité acceptée, note obligatoire si partielle (zéro compris) |

Toute action hors séquence renvoie 409, tout acteur non autorisé ou hors périmètre 403.

## 5. Algorithmes des fonctionnalités complémentaires

### 5.1 Proximité géographique

Chaque région possède un centroïde (latitude, longitude). La distance suit la formule de
haversine (`d = 2R·arcsin(√(sin²(Δφ/2) + cosφ₁·cosφ₂·sin²(Δλ/2)))`, R = 6371 km). Une région
inconnue renvoie 1 500 km.

### 5.2 Recommandation pour le donateur (0 à 100)

```
volume     = 50 × (reste / quantité demandée)
proximité  = 30 si même région, sinon max(0, 30 − distanceKm / 50)
ancienneté = min(20, âge en jours × 20 / 30)
score      = arrondi(borné à [0 ; 100])
```

Seules les demandes ouvertes avec un reste à couvrir positif sont suggérées (six au maximum).
Chaque suggestion affiche ses raisons : unités restantes, même région ou distance, réservations
en attente, ancienneté.

### 5.3 Optimisation de l'affectation (F6.6)

Score d'un couple don → besoin (0 à 100) :

```
proximité  = 35 si même région, sinon max(0, 35 − distanceKm / 45)
adéquation = min(1, quantité proposée / capacité disponible du besoin) × 20
priorité   = basse 10, normale 20, haute 30, urgente 45
score      = arrondi(borné à [0 ; 100])
```

Étapes de `buildAllocationPlan` :

1. Candidats dons : `availableQuantity > 0` et statut différent de `retire` — un don au statut
   `refuse` dont les unités sont libres reste candidat. Candidats besoins : `ouverte` et
   `needAvailable > 0` (réservations en attente déduites).
2. Construire les couples de même catégorie ; quantité = minimum entre le disponible du don et
   la capacité du besoin.
3. Trier par score décroissant, puis par besoin souhaité du donateur (départage), puis priorité,
   identifiants.
4. Affecter gloutonnement sans jamais dépasser les quantités.
5. Lister les dons non affectés avec un motif (aucune demande ouverte de la même catégorie,
   demandes déjà couvertes par le plan ou des réservations).

Le plan est une **prévisualisation** ; rien n'est écrit avant `POST
/api/admin/allocations/apply`, qui crée des affectations `en_attente_acceptation`, journalise
et notifie la structure et le donateur. L'optimiseur n'accepte jamais à la place d'une
structure.

## 6. Sécurité et périmètres

| Menace | Contre-mesure |
| --- | --- |
| Vol de mot de passe | argon2id (`@node-rs/argon2`), sel géré par la bibliothèque |
| Vol de session | cookie `HttpOnly`, `SameSite=Lax`, jeton aléatoire de 64 caractères, 7 jours, révocation en base |
| CSRF | mutation : `Origin` égal à l'hôte de la requête **et** `Content-Type` JSON, sinon 403 / 415 |
| Injection SQL | requêtes préparées avec paramètres liés (`?` → `$n`) |
| Élévation de privilèges | rôle, statut et propriété vérifiés sur chaque route ; inscription publique limitée à donateur/structure |
| Fuite entre comptes | `needScope`, `donationScope`, `affectationScope`, `operationScope` appliqués aux listes, détails, statistiques, exports et reçus |
| Périmètre logistique | vide = aucun accès (`1 = 0`), régions = accès limité, `national` explicite = toutes les régions ; appliqué aussi à `/api/needs`, `/api/donations`, `/api/affectations`, collecte, distribution, historique et statistiques |
| Journal réécrit | trigger SQL append-only + clés étrangères `RESTRICT` |
| XSS carte | échappement HTML des textes utilisateur dans les infobulles |
| Formules dans les exports | apostrophe préfixée sur `=`, `+`, `-`, `@` |
| Fuite de fichiers | résolution et vérification du préfixe `public/` |

## 7. Organisation du code

```
src/
  shared/types.ts        types, référentiels, libellés, calcul du statut global, helpers
  server/
    main.ts              démarrage, seed, écoute HTTP
    db.ts                schéma SQL, migrations, mappers, seed
    auth.ts              argon2id, sessions, cookie, utilisateur courant (avec périmètre)
    api.ts               routes, validation, règles métier, périmètres, fichiers statiques
    matching.ts          distance, scores 50/30/20 et 35/20/45, plan d'affectation (pur)
    notifications.ts     création, lecture et marquage des notifications
    documents.ts         PDF (reçus, synthèse) et CSV
  client/                React : vues par rôle, design system, styles
tests/
  api.test.ts            30 tests (scénarios 1 à 23 et 31 à 37)
  features.test.ts       7 tests (scénarios 24 à 30)
  matching.test.ts       21 tests d'algorithmes
  rules.test.ts          7 tests de règles et de statut global
scripts/make-icons.ts    génération des icônes
docs/                    livrables
public/                  index.html, build généré, icônes
```

## 8. Tests et reproductibilité

`npm test` recrée une base PostgreSQL jetable (`madrassa_test`) via `tests/setup.ts`, applique
le schéma puis exécute 65 tests avec `--test-concurrency=1`. Une configuration CI
(`.github/workflows/tests.yml`) fournit un service PostgreSQL 16 pour rejouer la suite.

## 9. Interfaces

Le détail écran par écran figure dans [`04-maquettes.md`](./04-maquettes.md). Les cas
d'utilisation, le diagramme de classes métier (onze classes, sans énumérations ni services
techniques), le scénario général de séquence et le cycle de vie de l'affectation figurent
dans [`03-uml/`](./03-uml/README.md).
