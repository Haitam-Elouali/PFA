# Guide utilisateur

Ce guide décrit les gestes de chaque profil sur la plateforme MadrassaSolidarité.

## 1. Se connecter

1. Ouvrir l'adresse affichée au démarrage (par exemple `http://127.0.0.1:5173`).
2. Saisir l'adresse e-mail et le mot de passe, puis « Se connecter ».
3. Pour découvrir la plateforme, utiliser un compte de démonstration :

| Rôle | Adresse | Mot de passe |
| --- | --- | --- |
| Administrateur | `admin@madrassa.ma` | `Admin1234` |
| Établissement | `ecole@madrassa.ma` | `Structure1234` |
| Association | `asso@madrassa.ma` | `Structure1234` |
| Structure en attente | `attente@madrassa.ma` | `Structure1234` |
| Donateur | `donateur@madrassa.ma` | `Donateur1234` |

La session dure sept jours ; « Se déconnecter » la supprime côté serveur.

## 2. Créer un compte

1. Onglet « Créer un compte ».
2. Choisir le type : **Donateur**, **Établissement scolaire** ou **Association**.
3. Renseigner le nom, l'organisation (obligatoire pour une structure), l'e-mail, le téléphone,
   la région et la ville, puis un mot de passe d'au moins 8 caractères.
4. Un donateur est actif immédiatement. Une structure est créée **en attente** : elle doit être
   validée par un administrateur. En attendant, elle peut compléter son profil mais pas publier
   de demande.

## 3. Parcours du donateur

### 3.1 Trouver une demande

- **Besoins** : filtrer par recherche, région ou catégorie ; chaque carte indique la quantité
  reçue sur la quantité demandée et un anneau de progression.
- **Carte des besoins** : visualiser les volumes par région ; cliquer sur une région pour
  recentrer la carte et lire le détail par catégorie.
- **Recommandations** : les six demandes les plus utiles pour vous. Le score (0 à 100) combine
  le volume manquant, la distance et l'ancienneté de la demande ; chaque suggestion affiche ses
  raisons.

### 3.2 Proposer un don

1. Depuis une demande, bouton « Proposer un don » ; ou depuis **Dons**, bouton « Proposer un
   don » (sans demande cible).
2. Indiquer le matériel, la quantité, la catégorie, éventuellement une précision.
3. La quantité ne peut pas dépasser le reste à couvrir de la demande.

Le don apparaît dans la colonne **Proposé** et la structure destinataire reçoit une
notification.

### 3.3 Suivre sa proposition

Le donateur propose le matériel et suit son avancement. Il ne déclenche pas les étapes
logistiques : l'administrateur coordonne et enregistre la collecte et la distribution.

| Étape | Qui agit | Action |
| --- | --- | --- |
| Proposé → Refusé | structure propriétaire | « Refuser » avec motif facultatif (F3.7) |
| Proposé → Retiré | donateur | « Retirer » avec motif facultatif, avant acceptation (F3.7) |
| Proposé → Accepté | structure propriétaire | « Accepter » tout ou partie de la quantité proposée |
| Accepté → Affectation | administrateur | « Affecter » une quantité à une demande |
| Accepté → En collecte | administrateur | « Collecte » : lieu et commentaire |
| En collecte → Distribué | administrateur | « Distribution » : lieu et commentaire |
| Distribué → Réception | structure destinataire | « Confirmer la réception » de chaque affectation, avec quantité reçue |

### 3.4 Télécharger un reçu

Une fois la réception confirmée par la structure destinataire, **Reçus & rapports** affiche le
don dans le tableau des reçus. Le bouton « PDF » télécharge une attestation avec le numéro
`MS-AAAA-NNNNN`, le donateur, les affectations (structure, demande, quantité reçue) et la
traçabilité complète.

## 4. Parcours de la structure bénéficiaire

### 4.1 Publier une demande

1. **Besoins** → « Publier une demande ».
2. Intitulé, description, catégorie (six choix), quantité, région (douze choix) et ville.
3. La demande est créée **ouverte**. Les donateurs de la même région sont notifiés.

### 4.2 Gérer la demande

- « Modifier » ajuste les informations ; la quantité ne peut pas descendre sous les unités déjà
  promises.
- Le statut passe automatiquement à **satisfaite** quand les quantités acceptées couvrent la
  demande.
- « Clôturer » ferme la demande aux nouvelles propositions.

### 4.3 Accepter, refuser et réceptionner

- **Dons** → colonne Proposé : « Accepter » une proposition rattachée à votre demande, en
  choisissant la quantité acceptée (tout ou partie, dans la limite du reste à couvrir), ou
  « Refuser » avec un motif facultatif (F3.7).
- Après l'enregistrement de la distribution par l'administrateur : « Confirmer la réception »
  pour chaque affectation destinée à un de vos besoins, avec la quantité reçue et une note
  facultative. Cette action est unique par affectation et horodatée côté serveur.
- L'historique conserve chaque geste (acteur, date, lieu, note).

## 5. Parcours de l'administrateur

### 5.1 Valider les comptes

**Validation des comptes** liste les structures en attente avec leurs coordonnées.
« Valider » autorise la publication ; « Refuser » bloque la connexion. La structure reçoit une
notification dans les deux cas.

### 5.2 Superviser

Le tableau de bord administrateur agrège toute la plateforme : quatre indicateurs (ouvertes,
satisfaites, volumes demandés et reçus), dons par catégorie, puis tableau basculable entre les
régions et les structures, et dernières opérations.

### 5.3 Affecter, collecter et distribuer

1. Sur un don **Accepté**, l'administrateur peut « Affecter » une quantité à une demande
   compatible (même catégorie), dans la limite de la quantité acceptée et du reste à couvrir.
   Un même don peut être réparti entre plusieurs demandes.
2. Une fois au moins une affectation enregistrée, « Collecte » enregistre le lieu et le
   commentaire ; puis « Distribution » enregistre la remise. Ces actions sont une coordination
   numérique : elles ne désignent pas le transporteur physique.
3. **Validation des comptes** → carte « Optimisation de l'affectation » → « Calculer le plan ».
   Le plan propose, pour chaque don accepté restant à affecter, une demande compatible avec
   une quantité, un score et une justification. Rien n'est enregistré à ce stade.
4. « Appliquer le plan » crée les affectations, journalise une opération `affectation` et
   notifie la structure et le donateur.

### 5.4 Exporter

**Reçus & rapports** propose la liste des dons (CSV), la synthèse (CSV) et la synthèse (PDF).
Les exports respectent le périmètre du compte connecté.

## 6. Notifications

La cloche de l'en-tête affiche le nombre de notifications non lues. Un clic ouvre la liste et
marque tout comme lu. Types : compte (validation, refus), besoin (nouvelle demande dans votre
région), don (proposition, acceptation, refus, retrait, affectation), collecte (collecte et
distribution enregistrées), réception (confirmation et reçu disponible). Cliquer sur une
notification ouvre la vue correspondante.

## 7. Installer l'application mobile (PWA)

La plateforme est une application web progressive : elle s'installe depuis le navigateur et
fonctionne hors ligne pour la coquille de l'application.

- **Android / Chrome** : menu ⋮ → « Installer l'application » (ou « Ajouter à l'écran
  d'accueil »).
- **iPhone / Safari** : bouton Partager → « Sur l'écran d'accueil ».
- L'icône Madrassa apparaît alors comme une application ; les données restent celles du serveur.

> L'installation complète et le mode hors ligne exigent HTTPS (ou `localhost`). La coquille
> (HTML, CSS, JS, icônes) est mise en cache ; les appels à l'API ne sont jamais mis en cache.

## 8. Questions fréquentes

**J'ai oublié mon mot de passe.** Il n'existe pas encore de réinitialisation automatique :
contacter l'administrateur, qui peut recréer le compte.

**Ma structure ne peut pas publier.** Son compte est « en attente » ou « refusé » : demander la
validation à l'administration.

**Je ne peux pas accepter un don.** Le don doit être rattaché à une de vos demandes, et la
quantité acceptée ne doit pas dépasser le reste à couvrir.

**Le reçu n'est pas disponible.** Il apparaît après la confirmation de réception par la
structure.

**La carte est vide.** Le fond nécessite un accès à OpenStreetMap ; les cercles et les fiches
régionales restent affichés même sans réseau.

**Puis-je annuler un don ?** Oui, avant acceptation : le donateur peut « Retirer » sa
proposition (F3.7). Une structure peut aussi « Refuser » la proposition avant acceptation.
Ensuite, le don suit le cycle normal.
