# Maquettes et charte des interfaces

Les maquettes sont décrites ici sous forme de gabarits et de spécifications ; l'interface
réelle, servie par `npm run dev`, en est l'implémentation fidèle. Aucun outil de maquettage
graphique n'a été utilisé : les écrans ont été conçus directement en HTML/CSS à partir de la
charte ci-dessous.

## 1. Identité visuelle — « zellige éditorial »

L'interface emprunte au zellige marocain sa géométrie — un **treillis d'octogones et de petits
carrés** (pavage 4.8.8), sans aucune étoile — et à l'édition sa typographie (titres serif, texte
sans-serif), sur un fond papier sable volontairement neutre.

### Couleurs

| Jeton | Valeur | Usage |
| --- | --- | --- |
| `--pine-800` | `#0f3d2e` | couleur primaire, en-tête, boutons principaux |
| `--pine-900` | `#0a2a1e` | barre latérale, titres sur fond clair |
| `--clay` | `#c25b3a` | alertes, accents, refus |
| `--amber` | `#d9a441` | mise en avant, badges, motif |
| `--sand-50` | `#fcf9f1` | fond général |
| `--sand-100` | `#f5efe1` | surfaces secondaires |
| `--ink` | `#15201a` | texte principal |
| `--muted` | `#78826f` | texte secondaire |

### Typographie

- Titres : **Fraunces** (serif variable), 600/700, interlettrage serré.
- Interface : **Instrument Sans**, 400/500/600.
- Chiffres alignés : `font-variant-numeric: tabular-nums` sur les colonnes numériques.

### Motif

Le treillis d'octogones est répété en SVG (data-URI) à faible opacité, uniquement dans deux
zones :

- **barre latérale** : trait sable à 16 % d'opacité sur le fond pin (motif `--pattern`) ;
- **zone de contenu** : trait pin à 5 % d'opacité sur le papier sable, tuile de 56 px
  (`--pattern-faint`).

Le bandeau du tableau de bord et le panneau de connexion réutilisent le motif clair, avec un
masque dégradé pour rester discrets. Le fond de page, lui, ne porte aucun motif.

L'icône PWA reprend un octogone régulier et un carré ambre, sans étoile ; elle est générée par
`scripts/make-icons.ts` (`npm run icons`).

### Composants du design system

`Button` (primary, ghost, danger, sand ; tailles md, sm, icon), `Card`, `CardHead`, `Field`,
`Chip` (ok, wait, info, danger, neutral), `ProgressRing`, `Empty`, `Modal` (Radix),
`Stat`, `Table`, `Board` (kanban 4 colonnes), `Flow` (journal), `Toast`.

## 2. Structure générale

```
┌────────────┬──────────────────────────────────────────────────────────┐
│  Monogramme│  Kicker · Titre de page            [statut] [org] [cloche]│
│  Madrassa  ├──────────────────────────────────────────────────────────┤
│            │                                                          │
│  Navigation│   Contenu de la vue courante                             │
│  (10 items)│   (cartes, tables, kanban, carte, formulaires)           │
│            │                                                          │
│  Profil    │                                                          │
│  Déconnexion                                                         │
└────────────┴──────────────────────────────────────────────────────────┘
```

- Barre latérale fixe de 250 px, fond pin profond, motif zellige.
- Barre supérieure : contexte (kicker), titre de page et cloche de notifications — rien d'autre.
- Contenu centré, largeur maximale 1200 px, espacement vertical 20 px.
- Toast en bas à droite pour chaque confirmation ou erreur.

**Principe de sobriété** : un écran = une intention. Pas de bandeau décoratif, pas d'indicateur
en double, pas de bouton sans action disponible. Les informations secondaires (date de
publication, description du rôle, liste complète des comptes) sont masquées ou repliées.

## 3. Écrans

### 3.1 Connexion / inscription

Deux colonnes pleine hauteur : à gauche un panneau éditorial (titre, promesse, trois chiffres
clés), à droite le formulaire. Onglets « Connexion » / « Créer un compte ». Le formulaire
d'inscription propose trois types de compte (donateur, établissement, association) ; les champs
d'adresse n'apparaissent que pour les structures.

```
┌───────────────────────────┬───────────────────────────┐
│  م  MadrassaSolidarité    │  Connexion | Créer un compte │
│  « La solidarité, en      │  Adresse e-mail  [________]│
│    chiffres. »            │  Mot de passe    [________]│
│  6 catégories · 12 régions│  [ Se connecter ]          │
│  4 statuts de don         │  Comptes de démonstration  │
└───────────────────────────┴───────────────────────────┘
```

### 3.2 Tableau de bord

Écran volontairement réduit à l'essentiel : aucun bandeau décoratif, aucun bouton.

1. Quatre indicateurs : demandes ouvertes, demandes satisfaites, unités demandées (avec les
   unités promises), unités reçues.
2. Graphique en barres « Dons par catégorie » (Recharts) et flux des dernières opérations.
3. Tableau « Demandes et volumes » avec deux boutons de regroupement : région ou structure.
4. Si administrateur : une seule ligne d'alerte pour les comptes en attente.

### 3.3 Besoins

Barre de filtres (recherche, région, catégorie, statut) puis grille de cartes. Chaque carte
affiche l'intitulé, la structure, la localisation, la quantité, un anneau de progression
(reçu / demandé) et les actions autorisées : « Proposer un don », « Modifier », « Clôturer ».
Les boutons n'apparaissent que pour les rôles habilités.

### 3.4 Carte des besoins

Carte Leaflet occupant 480 px de haut, centrée sur le Maroc. Un cercle par région, surface
proportionnelle au volume demandé, couleur selon la couverture (pin ≥ 60 %, ambre 25–59 %,
terre cuite < 25 %). Un clic centre la carte ; une infobulle liste les trois premières
catégories. Sous la carte : légende, totaux, mention OpenStreetMap. À droite : régions
classées par volume avec barre de couverture et détail par catégorie. Filtre catégorie en
en-tête de carte.

### 3.5 Dons (kanban)

Quatre colonnes : Proposé, Accepté, En collecte, Distribué. Chaque carte de don montre le
matériel, la quantité, la catégorie, le donateur, la demande liée (ou « non affecté »), la note
et les actions de l'étape. Le bouton « Proposer un don » ouvre une modale Radix.

### 3.6 Collecte et distribution

Trois colonnes par étape logistique (à collecter, en collecte, à réceptionner), sans texte
d'explication répété. Chaque ligne montre le matériel, la quantité, le donateur et la demande,
puis l'action unique de l'étape : « Collecte », « Distribution » ou « Réception ».

### 3.7 Recommandations

Une phrase de contexte, puis jusqu'à six cartes : anneau de score, intitulé de la demande,
structure, catégorie, reste à couvrir, distance, deux raisons sous forme de puces et un seul
bouton « Proposer ce don ». La formule du score tient en une ligne sous la grille.

### 3.8 Historique

Trois filtres seulement — Toutes, Dons (proposition, affectation, acceptation), Livraisons
(collecte, distribution, réception) — et journal vertical : icône par type, matériel, demande,
date, acteur, lieu, note.

### 3.9 Reçus et rapports

Trois lignes de téléchargement (liste des dons CSV, synthèse CSV, synthèse PDF), puis tableau
des dons réceptionnés avec un seul bouton « PDF » par ligne. Aucun indicateur redondant.

### 3.10 Validation des comptes (administrateur)

Cartes des comptes en attente (organisation, type, responsable, e-mail, téléphone, localisation,
date) avec « Valider » / « Refuser ». La liste complète des comptes est repliée dans un bloc
« Tous les comptes (N) » : elle ne s'affiche qu'à la demande. Vient ensuite la carte
« Optimisation de l'affectation » : un bouton de calcul, puis le plan (don, demande, unités,
score, justification) et « Appliquer le plan » une fois le plan calculé.

### 3.11 Profil

Formulaire (nom, organisation, téléphone, région, ville) et carte d'identité réduite à trois
lignes : rôle, adresse e-mail, statut.

## 4. États des écrans

| État | Rendu |
| --- | --- |
| Chargement | texte discret « Chargement… », jamais de saut de mise en page |
| Vide | composant `Empty` : icône, titre, phrase d'explication |
| Erreur | toast `danger`, message serveur affiché tel quel |
| Succès | toast `ok`, données rechargées automatiquement |

## 5. Responsive

| Largeur | Adaptation |
| --- | --- |
| ≥ 1180 px | barre latérale fixe, kanban 4 colonnes, grilles 2 colonnes |
| 960 – 1179 px | kanban 2 colonnes |
| ≤ 960 px | barre latérale horizontale en haut, grilles sur une colonne, héro empilé |
| ≤ 720 px | kanban et cartes sur une colonne, carte 340 px, onglets de navigation défilants, marges réduites, `safe-area-inset` respecté |
| PWA installée | affichage `standalone`, thème pin, icône masquable |

## 6. Accessibilité

- Contrastes vérifiés sur les couples texte/fond de la charte.
- Focus visible sur tous les éléments interactifs ; modales avec piège de focus (Radix).
- `aria-current` sur la navigation, `aria-expanded` et `aria-label` sur la cloche.
- Alternatives textuelles : libellés des icônes, `aria-label` de la carte.
- Information jamais portée par la seule couleur : les états sont aussi écrits (chips,
  libellés de statut).
- `prefers-reduced-motion` désactive les animations.

## 7. Micro-interactions

- Transition d'ouverture des modales (fondu + léger déplacement).
- Survol des cartes de don et des lignes de tableau (fond sable).
- Jauge et anneaux animés par transition CSS sur `stroke-dashoffset`.
- Toasts pendant 5 secondes maximum.
