# Maquettes et charte des interfaces

Les maquettes sont décrites ici sous forme de gabarits et de spécifications ; l'interface
réelle, servie par `npm run dev`, en est l'implémentation fidèle. Aucun outil de maquettage
graphique n'a été utilisé : les écrans ont été conçus directement en HTML/CSS à partir de la
charte ci-dessous.

## 1. Identité visuelle — « registre »

L'interface prend l'apparence d'un registre imprimé : papier chaud, encre verte presque noire,
filets d'un pixel, angles presque droits et aucune ombre. Le safran signale l'action, la
garance les alertes. Les grands chiffres du tableau de bord sont composés en serif, comme un
relevé comptable.

### Couleurs

| Jeton | Valeur | Usage |
| --- | --- | --- |
| `--paper` | `#fbf7ec` | cartes, panneaux, champs |
| `--sand-50` | `#f5f0e2` | fond général |
| `--sand-100` | `#efe7d5` | surfaces secondaires, survols |
| `--sand-200` | `#e2d8c0` | séparateurs pleins |
| `--sand-300` | `#cfc2a4` | filets pâles, chiffres secondaires |
| `--ink` | `#17211c` | texte principal, filets forts |
| `--ink-soft` | `#36443c` | texte courant atténué |
| `--muted` | `#6d7568` | légendes, texte secondaire |
| `--pine-950` | `#0c1613` | bas de la barre latérale |
| `--pine-900` | `#12211c` | barre latérale, panneaux sombres |
| `--pine-800` | `#1b332b` | surfaces sombres secondaires |
| `--pine-700` | `#1f4d41` | couleur primaire, boutons, éléments actifs |
| `--pine-100` | `#dbe7de` | fonds d'état favorable |
| `--clay` | `#b0442f` | refus, alertes, troisième série du graphique |
| `--clay-dark` | `#8a3323` | survol des actions destructrices |
| `--amber` | `#c08b1c` | mise en avant, accent du motif |
| `--sky` | `#2b5d70` | informations |

Rayons : `--radius-xl: 6px`, `--radius: 4px`, `--radius-sm: 3px`. Les ombres sont réduites à
un filet d'un pixel (`--shadow-sm`) ou supprimées ; la hiérarchie vient des filets et du papier.

### Typographie

- Titres, chiffres et date : **Fraunces** (variable, graisses 400 à 600), italique pour la date.
- Interface et texte courant : **Inter** (variable, 400 à 600).
- Les deux polices sont installées avec npm (`@fontsource-variable/fraunces`,
  `@fontsource-variable/inter`) et servies par le build : la typographie ne dépend d'aucun
  réseau au chargement.
- Chiffres alignés : `font-variant-numeric: tabular-nums` sur les colonnes numériques.

### Motif

Une étoile à huit branches (khatam) est tracée en SVG (data-URI), en deux versions :

- **barre latérale** : trait safran (18 %) posé en filigrane à 50 % sur le fond pin, tuile de
  48 px (`--pattern`) ;
- **zone de contenu** : trait encre à 3,5 % d'opacité, tuile de 56 px (`--pattern-faint`).

Le panneau de connexion et le bloc d'accueil reprennent le motif sombre, adouci par un masque.
Le fond de page, lui, ne porte aucun motif.

L'icône de l'application garde un octogone régulier et un carré ambre, généré par `scripts/make-icons.ts`
(`npm run icons`).

### Composants du design system

`Button` (primary, ghost, danger, sand ; tailles md, sm, icon), `Card`, `CardHead`, `Field`,
`Chip` (ok, wait, info, danger, neutral), `ProgressRing`, `Empty`, `Modal` (Radix),
`Stat`, `Table`, `Board` (kanban 9 colonnes), `Flow` (journal), `Toast`.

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

- Barre latérale fixe de 262 px, fond pin profond, motif khatam.
- Barre supérieure : contexte (kicker), titre de page et cloche de notifications — rien d'autre.
- Contenu pleine largeur, marges latérales de 1,2 à 2,8 rem selon l'écran, espacement vertical
  de 1,1 rem.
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
│  9 statuts de don         │  Comptes de démonstration  │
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

Barre de filtres (recherche, région, catégorie, priorité, statut) puis grille de cartes. Chaque
carte affiche l'intitulé, la priorité (libellé et couleur), le statut, la structure, la
localisation, la quantité, un anneau de progression (reçu / demandé) et les actions
autorisées : « Proposer un don », « Modifier », « Clôturer » / « Réouvrir ». Les boutons
n'apparaissent que pour les rôles habilités.

### 3.4 Carte des besoins

Carte Leaflet occupant 480 px de haut, centrée sur le Maroc. Un cercle par région, surface
proportionnelle au volume demandé, couleur selon la couverture (pin ≥ 60 %, ambre 25–59 %,
terre cuite < 25 %). Un clic centre la carte ; une infobulle liste les trois premières
catégories. Sous la carte : légende, totaux, mention OpenStreetMap. À droite : régions
classées par volume avec barre de couverture et détail par catégorie. Filtre catégorie en
en-tête de carte.

### 3.5 Dons et affectations (kanban)

Neuf colonnes, une par statut global calculé : Proposé, En attente d'acceptation, Accepté, En
collecte, Distribué, Réception partielle, Réceptionné, Refusé, Retiré. Chaque carte de don
montre le matériel, la quantité (proposée, retirée, réservée, acceptée, distribuée, reçue,
disponible), la catégorie, le donateur, la demande souhaitée (ou « aucune demande
souhaitée »), la note, les affectations avec leur propre statut et les actions autorisées :
« Retirer des quantités » (donateur, quantités libres), « Affecter à une demande » et
« Annuler » une affectation en attente (administrateur), « Accepter » / « Refuser » et
« Confirmer la réception » par affectation (structure propriétaire du besoin), « Collecte » /
« Distribution » (responsable logistique dans son périmètre). Le bouton « Proposer un don »
ouvre une modale Radix.

### 3.6 Collecte et distribution

Trois colonnes par étape logistique (collecte à enregistrer, distribution à enregistrer,
réception à confirmer), sans texte d'explication répété. Chaque ligne montre le matériel, la
quantité, le donateur et la demande, puis les actions de l'étape : « Collecte » et
« Distribution » pour le responsable logistique dans son périmètre ; « Confirmer la réception »
par affectation pour la structure propriétaire du besoin, avec quantité reçue (0 accepté) et
note obligatoire si réception partielle.

### 3.7 Recommandations

Une phrase de contexte, puis jusqu'à six cartes : anneau de score, intitulé de la demande,
structure, catégorie, reste à couvrir, distance, deux raisons sous forme de puces et un seul
bouton « Proposer ce don ». La formule du score tient en une ligne sous la grille.

### 3.8 Historique

Trois filtres seulement — Toutes, Dons (proposition, affectation, acceptation, refus, retrait),
Livraisons (collecte, distribution, réception) — et journal vertical : icône par type, matériel,
demande, date, acteur, lieu, note.

### 3.9 Reçus et rapports

Trois lignes de téléchargement (liste des dons CSV, synthèse CSV, synthèse PDF), puis tableau
des dons réceptionnés avec un seul bouton « PDF » par ligne. Aucun indicateur redondant.

### 3.10 Validation des comptes (administrateur)

Cartes des comptes en attente (organisation, type, responsable, e-mail, téléphone, localisation,
date) avec « Valider » / « Refuser ». La liste complète des comptes est repliée dans un bloc
« Tous les comptes (N) » : elle ne s'affiche qu'à la demande. Vient ensuite la carte
« Optimisation de l'affectation » : un bouton de calcul, puis le plan (don avec quantité
disponible, demande ouverte, quantité proposée, score, justification, dons non affectés et
motifs) et « Appliquer le plan » une fois le plan calculé. Le formulaire de rôle précise le
périmètre logistique : régions séparées par des virgules, ou `national`, vide = aucun accès.

### 3.11 Profil

Formulaire (nom, organisation, téléphone, région, ville) et carte d'identité réduite aux
informations utiles : rôle, adresse e-mail, statut et, pour le responsable logistique, son
périmètre (ou « aucun périmètre attribué »).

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
| ≥ 1180 px | barre latérale fixe de 262 px, kanban 9 colonnes à défilement horizontal, grilles 2 colonnes |
| 960 – 1179 px | kanban 2 colonnes |
| ≤ 960 px | barre latérale repliée en bandeau en haut, navigation qui passe à la ligne, grilles sur une colonne, héro empilé |
| ≤ 720 px | kanban et cartes sur une colonne, carte 340 px, onglets de navigation défilants, marges réduites, `safe-area-inset` respecté |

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
