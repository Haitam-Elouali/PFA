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
- La **base** est un serveur PostgreSQL 16 : le schéma (six tables, index, contraintes) et le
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

Cinq tables métier et une table de notifications. Les quantités sont des entiers contrôlés par
`CHECK`, les identifiants des `bigint` générés par identité, les dates des `timestamptz` (UTC)
lues en millisecondes par l'API.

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
| `role` | TEXT | `admin` \| `donateur` \| `structure` |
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

Les quantités **engagées** et **reçues** ne sont pas stockées : elles sont calculées par
sous-requête, ce qui évite toute désynchronisation.

### 3.4 `donations`

`id`, `donor_id` → `users.id`, `need_id` → `needs.id` (`NULL` si non affecté, `ON DELETE SET
NULL`), `category_id`, `item`, `quantity`, `status` (`propose` \| `accepte` \| `en_collecte` \|
`distribue`), `note`, `received_at` (`NULL` tant que la réception n'est pas confirmée),
`created_at`, `updated_at`.

### 3.5 `operations`

`id`, `donation_id` → `donations.id` (cascade), `need_id`, `type` (`proposition`,
`affectation`, `acceptation`, `collecte`, `distribution`, `reception`), `actor_id` → `users.id`,
`location`, `note`, `created_at`.

C'est la table d'audit : chaque transition du don y écrit une ligne, ce qui rend l'historique
reconstructible et opposable.

### 3.6 `notifications`

`id`, `user_id` → `users.id` (cascade), `kind`, `title`, `body`, `link` (vue à ouvrir),
`read_at`, `created_at`. Une ligne par destinataire ; aucune notification n'est envoyée par
e-mail.

### 3.7 Index

`users(status, role)`, `sessions(user_id)`, `needs(owner_id)`, `needs(region, category_id,
status)`, `donations(need_id)`, `donations(donor_id)`, `donations(status)`,
`operations(donation_id)`, `operations(created_at DESC)`,
`notifications(user_id, created_at DESC)`.

### 3.8 Cardinalités

- un `users` (structure) publie **0..n** `needs` ;
- un `users` (donateur) émet **0..n** `donations` ;
- une `needs` reçoit **0..n** `donations` ;
- une `donation` génère **1..n** `operations` ;
- un `users` reçoit **0..n** `notifications` ;
- un `users` possède **0..n** `sessions`.

## 4. Cycle de vie d'un don

```
proposé ──accepter(struct.)──► accepté ──collecter(donateur)──► en collecte
                                                                    │
                                                        distribuer(donateur)
                                                                    ▼
                                                               distribué
                                                                    │
                                                     recevoir(struct.) → received_at
```

Règles invariantes :

1. Seule la structure propriétaire de la demande accepte.
2. Seul le donateur propriétaire collecte et distribue ; l'administrateur peut agir en secours.
3. La réception n'est possible qu'après distribution et une seule fois.
4. Une action hors séquence est refusée avec le statut courant dans le message.
5. L'acceptation vérifie que la quantité ne dépasse pas le reste à couvrir.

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

### 5.3 Optimisation de l'affectation

Problème : affecter des dons non affectés (`need_id NULL`, statut `propose`) à des demandes
ouvertes, en respectant catégorie et capacité.

1. Construire tous les couples (don, demande) admissibles : même catégorie, reste à couvrir
   supérieur ou égal à la quantité offerte.
2. Noter chaque couple :
   `35 × proximité + 20 × (quantité / reste) + 45 × priorité(demande)`,
   avec `priorité = 0,75 × (reste / quantité) + 0,25 × min(1, ancienneté/45 j)`.
3. Trier les couples par score décroissant, puis par priorité de la demande.
4. Affecter gloutonnement, en décrémentant la capacité restante de chaque demande.
5. Exposer les dons non affectés avec un motif (catégorie absente, capacité insuffisante,
   demande déjà couverte par le plan).

Le calcul est **une prévisualisation** : rien n'est écrit avant validation par
l'administrateur. L'application écrit alors `need_id`, journalise une opération
`affectation` et notifie la structure et le donateur.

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
scripts/make-icons.ts    génération des icônes PWA (encodeur PNG + rasterisation)
docs/                    livrables
public/                  index.html, build généré, manifeste, service worker, icônes
```

## 8. Interfaces

Le détail écran par écran figure dans [`04-maquettes.md`](./04-maquettes.md). Les cas d'utilisation,
le diagramme de classes et le scénario de séquence figurent dans [`03-uml/`](./03-uml/README.md).
