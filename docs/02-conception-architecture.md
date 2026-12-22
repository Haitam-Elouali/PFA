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
PostgreSQL 16 (pool pg, transactions, contraintes déclaratives)
```

- Le **client** est une application React compilée par `Vite 6` en un fichier JS et un fichier
  CSS. Aucun routeur côté client : une barre latérale change la vue affichée.
- Le **serveur** expose une API JSON sous `/api/*` et sert les fichiers statiques de `public/`.
- La **base** est un serveur PostgreSQL 16 : le schéma (sept tables, index, contraintes) et le
  jeu de démonstration sont créés au premier démarrage.

## 2. Justification des choix techniques

| Choix | Rôle | Justification |
| --- | --- | --- |
| **Node.js 22 LTS** | runtime du serveur, des tests et des scripts | version supportée à long terme, écosystème standard ; le TypeScript est exécuté par `tsx` |
| **Hono** | routeur HTTP | API légère et typée, middlewares composables (session, origine, contenu), erreurs centralisées |
| **PostgreSQL 16** | base de données | contraintes déclaratives, transactions, index partiels, fonctions analytiques, sauvegarde à chaud et restauration à un instant précis |
| **Vite 6** | build du client | rechargement à chaud en développement, sortie minifiée en deux fichiers ; remplace le bundler du runtime |
| **React 19** | interface | rendu déclaratif, état local suffisant pour des écrans autonomes |
| **Radix UI Dialog** | modales | accessibilité native : piège de focus, fermeture par `Échap`, restitution du focus |
| **Recharts** | graphique | graphique en barres réactif et léger, intégré au rendu React |
| **lucide-react** | iconographie | jeu d'icônes cohérent et arborescent |
| **Leaflet + OpenStreetMap** | carte | bibliothèque cartographique libre, sans clé d'API, tuiles OpenStreetMap |
| **pdf-lib** | reçus et rapports PDF | génération de PDF 100 % JavaScript, sans service externe ni binaire système |
| **CSS maison à jetons** | design system | identité visuelle propre (zellige éditorial) plutôt que classes utilitaires génériques ; Tailwind n'apporterait que des classes à surcharger |

## 3. Modèle de données

Six tables métier et une table de notifications, soit **sept tables** (version 3.2). Les
quantités sont des entiers contrôlés par `CHECK`, les identifiants des `bigint` générés par
identité, les dates des `timestamptz` (UTC) lues en millisecondes par l'API.

Les **catégories de matériel** et les **régions** sont des référentiels fermés, définis une seule
fois dans `src/shared/types.ts` et partagés par le client et le serveur. Ils restent dans le code
plutôt que dans une table : ils changent rarement, doivent être identiques des deux côtés, et un
référentiel en base imposerait une migration à chaque libellé. L'intégrité est garantie à
l'écriture : toute valeur est validée par `choice(...)` avant insertion, et les colonnes
`category_id` / `region` ne peuvent donc contenir qu'une valeur du référentiel.

### 3.1 `users`

| Colonne | Type | Contrainte |
| --- | --- | --- |
| `id` | bigint | identité, clé primaire |
| `role` | TEXT | `admin` \| `logistique` \| `donateur` \| `structure` |
| `org_type` | TEXT | `etablissement` \| `association` (structures seulement) |
| `display_name` | TEXT | nom du responsable |
| `organisation` | TEXT | raison sociale (structures) |
| `email` | TEXT | unique, minuscules |
| `password_hash` | TEXT | argon2id |
| `phone`, `region`, `city` | TEXT | coordonnées |
| `status` | TEXT | `actif` \| `en_attente` \| `refuse` |
| `created_at` | timestamptz | inscription |

### 3.2 `sessions`

`token` (clé primaire, 64 caractères aléatoires), `user_id` → `users.id` (cascade),
`created_at`, `expires_at` (7 jours). La déconnexion supprime la ligne : le cookie devient
inutilisable côté serveur.

### 3.3 `needs`

`id`, `owner_id` → `users.id`, `title`, `description`, `category_id`, `quantity`,
`region`, `city`, `status` (`ouverte` \| `satisfaite` \| `cloturee`), `created_at`,
`updated_at`.

Les quantités **engagées** (somme des quantités acceptées) et **reçues** (somme des quantités
reçues sur les affectations) ne sont pas stockées : elles sont calculées par sous-requête, ce qui
évite toute désynchronisation.

### 3.4 `donations`

`id`, `donor_id` → `users.id`, `need_id` → `needs.id` (`NULL` si aucune demande cible, `ON
DELETE SET NULL` : simple préférence du donateur, F3.2), `category_id`, `item`, `quantity`
(quantité proposée), `accepted_quantity` (`NULL` avant acceptation, sinon comprise entre 1 et
`quantity`), `status` (`propose` \| `accepte` \| `en_collecte` \| `distribue` \| `refuse` \|
`retire`), `note`, `created_at`, `updated_at`.

### 3.5 `affectations`

Table ajoutée en version 3.2 pour matérialiser le lien plusieurs-à-plusieurs entre un don et un
besoin : `id`, `donation_id` → `donations.id` (cascade), `need_id` → `needs.id` (cascade),
`quantity` (quantité affectée), `received_quantity` (`NULL` tant que la réception n'est pas
confirmée), `note`, `admin_id` → `users.id` (administrateur qui réalise l'affectation),
`reception_confirmed_at` (`NULL` tant que la réception n'est pas confirmée),
`reception_note`, `created_at`.

Elle porte la quantité reçue et les informations de réception, ce qui évite une table séparée.
Un même don peut être réparti entre plusieurs besoins et un même besoin recevoir plusieurs
dons.

### 3.6 `operations`

`id`, `donation_id` → `donations.id` (cascade), `need_id`, `type` (`proposition`,
`affectation`, `acceptation`, `refus`, `retrait`, `collecte`, `distribution`, `reception`),
`actor_id` → `users.id`, `location`, `note`, `created_at`.

C'est la table d'audit : chaque transition du don et chaque réception d'affectation y écrit une
ligne, ce qui rend l'historique reconstructible et opposable.

### 3.7 `notifications`

`id`, `user_id` → `users.id` (cascade), `kind`, `title`, `body`, `link` (vue à ouvrir),
`read_at`, `created_at`. Une ligne par destinataire ; aucune notification n'est envoyée par
e-mail.

### 3.8 Index

`users(status, role)`, `sessions(user_id)`, `needs(owner_id)`, `needs(region, category_id,
status)`, `donations(need_id)`, `donations(donor_id)`, `donations(status)`,
`affectations(donation_id)`, `affectations(need_id)`, `operations(donation_id)`,
`operations(created_at DESC)`, `notifications(user_id, created_at DESC)`.

### 3.9 Cardinalités

- un `users` (structure) publie **0..n** `needs` ;
- un `users` (donateur) émet **0..n** `donations` ;
- une `donation` peut viser **0..1** `need` (préférence F3.2) ;
- une `donation` est répartie en **0..n** `affectations` ;
- un `need` reçoit **0..n** `affectations` ;
- un `users` (administrateur) réalise **0..n** `affectations` ;
- une `donation` génère **1..n** `operations` ;
- un `users` reçoit **0..n** `notifications` ;
- un `users` possède **0..n** `sessions`.

## 4. Cycle de vie d'un don

```
proposé ──accepter ou refuser(structure)──► accepté / refusé
   │
   └──retirer(donateur)──► retiré

accepté ──affecter(admin)──► affectation(s) ──collecter(logistique)──► en collecte
                                                                           │
                                                          distribuer(logistique)
                                                                           ▼
                                                                       distribué
                                                                           │
                                   confirmer la réception(structure, par affectation)
```

Règles invariantes :

1. Seule la structure propriétaire du besoin accepte (tout ou partie), refuse ou confirme la
   réception de chaque affectation.
2. Seul le donateur propriétaire retire sa proposition avant acceptation.
3. Seul l'administrateur affecte une quantité à une demande. Seul le responsable logistique
   enregistre ensuite la collecte et la distribution. Ces actions sont une coordination
   numérique, pas le transport physique.
4. Une affectation respecte deux plafonds : somme affectée ≤ quantité acceptée du don ; somme
   affectée à une demande ≤ reste à couvrir de la demande (sauf demande cible déjà réservée).
5. La collecte exige au moins une affectation ; la réception n'est possible qu'après
   distribution, une seule fois par affectation, et enregistre la quantité reçue.
6. Une action hors séquence est refusée avec le code 409 et le statut courant dans le message.
7. L'acceptation vérifie que la quantité acceptée ne dépasse pas le reste à couvrir.

## 5. Algorithmes des fonctionnalités complémentaires

### 5.1 Proximité géographique

Chaque région possède un centroïde (latitude, longitude). La distance est calculée par la
formule de haversine :

```
d = 2R · arcsin( √( sin²(Δφ/2) + cos φ₁ · cos φ₂ · sin²(Δλ/2) ) ),  R = 6371 km
```

Une région inconnue renvoie 1 500 km, ce qui la pénalise sans la rendre inéligible.

### 5.2 Score de recommandation (0 à 100)

```
score = 45 × (reste / quantité)                          volume manquant
      + 30 si même région, sinon max(0, 30 − distance/50) proximité
      + min(20, 0,7 × ancienneté en jours)                urgence
```

Le score est arrondi et borné à 100. Chaque suggestion expose les raisons textuelles
correspondantes (« 198 km », « aucune promesse enregistrée »…) : le classement est
explicable, pas une boîte noire.

### 5.3 Optimisation de l'affectation (F6.6)

Problème : répartir la quantité acceptée et non encore affectée des dons au statut `accepte`
entre les demandes ouvertes, en respectant catégorie et capacité. La quantité affectée peut
être partielle : un don peut être réparti entre plusieurs besoins et un besoin recevoir
plusieurs dons.

1. Construire tous les couples (don, demande) admissibles : même catégorie, reste à affecter
   du don positif, demande non clôturée ; la demande cible du don (F3.2) est admise sans
   consommer sa capacité, car la quantité acceptée l'a déjà réservée.
2. Quantité proposée = minimum entre le reste à affecter du don et la capacité de la demande.
   Noter chaque couple : `35 × proximité + 20 × (quantité / reste) + 45 × priorité(demande)`,
   avec `priorité = 0,75 × (reste / quantité) + 0,25 × min(1, ancienneté/45 j)`.
3. Trier les couples par score décroissant, puis par priorité de la demande.
4. Affecter gloutonnement : décrémenter le reste du don et, hors demande cible, la capacité
   restante de la demande.
5. Exposer les dons non affectés avec un motif (catégorie absente, demandes déjà couvertes).

Le calcul est **une prévisualisation** : rien n'est écrit avant validation par
l'administrateur. L'application insère alors une ligne `affectations`, journalise une
opération `affectation` et notifie la structure et le donateur.

## 6. Sécurité

| Menace | Contre-mesure |
| --- | --- |
| Vol de mot de passe en base | argon2id (`@node-rs/argon2`), sel géré par la bibliothèque |
| Vol de session | cookie `HttpOnly`, `SameSite=Lax`, jeton aléatoire de 64 caractères, expiration 7 jours, révocation en base |
| CSRF | toute mutation exige un en-tête `Origin` identique à l'hôte de la requête **et** un `Content-Type` JSON ; sinon 403 / 415 |
| Injection SQL | uniquement des requêtes préparées avec paramètres liés |
| Élévation de privilèges | contrôle de rôle et de propriété sur chaque route, jamais de confiance dans un identifiant client |
| Fuite de données entre comptes | périmètres SQL (`donationScope`, `needScope`, `operationScope`) appliqués à toutes les lectures |
| XSS dans les popups de carte | échappement HTML des textes utilisateur avant insertion |
| Injection de formules dans les exports | apostrophe préfixée sur `=`, `+`, `-`, `@` |
| Fuite de fichiers | résolution et vérification du préfixe du dossier `public` |
| Mots de passe dans les logs | aucune journalisation de requête sensible |

## 7. Organisation du code

```
src/
  shared/types.ts        types, référentiels (6 catégories, 12 régions), libellés, calculs d'affichage
  server/
    main.ts              démarrage, seed, écoute HTTP
    db.ts                schéma SQL, mappers, données de démonstration
    auth.ts              hachage, sessions, cookie, utilisateur courant
    api.ts               routes, validation, règles métier, fichiers statiques
    matching.ts          distance, scores, plan d'affectation (pur, testable)
    notifications.ts     création, lecture et marquage des notifications
    documents.ts         PDF (reçus, synthèse) et CSV
  client/
    shell.tsx            navigation, en-tête, session, toasts
    api.ts               client HTTP, helpers de rôle
    ui.tsx               boutons, cartes, champs, modales, anneaux de progression
    style.css            design system complet
    auth-screen.tsx dashboard.tsx  needs.tsx  donations.tsx  distribution.tsx
    recommendations.tsx map.tsx  notifications.tsx  reports.tsx
    history.tsx admin.tsx profile.tsx donation-actions.tsx
tests/
  api.test.ts            modules 1 à 5
  features.test.ts       modules complémentaires
  matching.test.ts       algorithmes (distance, scores, affectation)
  rules.test.ts          règles d'affichage
scripts/make-icons.ts    génération des icônes de l'application (encodeur PNG + rasterisation)
docs/                    livrables
public/                  index.html, build généré, icônes
```

## 8. Interfaces

Le détail écran par écran figure dans [`04-maquettes.md`](./04-maquettes.md). Les cas d'utilisation,
le diagramme de classes et le scénario de séquence figurent dans [`03-uml/`](./03-uml/README.md).
