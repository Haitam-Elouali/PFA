# Guide utilisateur

Ce guide décrit les gestes de chaque profil sur la plateforme MadrassaSolidarité. L'ordre du
cycle est toujours le même : **le donateur propose, l'administrateur affecte, la structure
décide, le responsable logistique collecte puis distribue, la structure confirme la réception.**

## 1. Se connecter

1. Ouvrir l'adresse affichée au démarrage (par exemple `http://127.0.0.1:5173`).
2. La page d'accueil publique présente les besoins et la carte. Cliquer sur « Espace
   connexion » pour afficher le formulaire.
3. Saisir l'adresse e-mail et le mot de passe, puis « Se connecter ».
4. Comptes de démonstration :

| Rôle | Adresse | Mot de passe |
| --- | --- | --- |
| Administrateur | `admin@madrassa.ma` | `Admin1234` |
| Responsable logistique (périmètre national) | `logistique@madrassa.ma` | `Logistique1234` |
| École (structure validée) | `ecole@madrassa.ma` | `Structure1234` |
| Association (structure validée) | `asso@madrassa.ma` | `Structure1234` |
| Structure en attente | `attente@madrassa.ma` | `Structure1234` |
| Donateur | `donateur@madrassa.ma` | `Donateur1234` |

La session dure sept jours ; « Se déconnecter » la supprime côté serveur.

## 2. Créer un compte

1. Onglet « Créer un compte ».
2. Choisir le type : **Donateur**, **Établissement scolaire** ou **Association**.
3. Renseigner le nom, l'organisation (obligatoire pour une structure, facultative pour un
   donateur particulier ou une entreprise), l'e-mail, le téléphone, la région, la ville et un
   mot de passe d'au moins 8 caractères.
4. Un donateur est actif immédiatement. Une structure est créée **en attente** : elle doit être
   validée par un administrateur. En attendant, elle complète son profil mais ne publie pas de
   demande et ne décide pas d'affectation.
5. Les rôles responsable logistique et administrateur ne sont jamais créés par ce formulaire :
   le responsable logistique est attribué par l'administrateur, le compte administrateur
   initial est provisionné de façon sécurisée.

## 3. Profil visiteur

Sans connexion, un visiteur consulte les besoins publics en lecture seule (filtres recherche,
région, catégorie, priorité, statut), la carte des besoins et les détails d'un besoin. Il ne
peut rien publier ni modifier. Toute écriture exige un compte et une session.

## 4. Parcours du donateur

### 4.1 Trouver une demande

- **Besoins** : filtrer par recherche, région, catégorie, priorité ou statut ; chaque carte
  indique la priorité (libellé et couleur), le statut, la quantité reçue sur la demande et un
  anneau de progression.
- **Carte des besoins** : volumes par région, filtre par catégorie.
- **Recommandations** : six demandes classées de 0 à 100 (volume restant 50 points, proximité
  30 points, ancienneté 20 points), chacune avec ses raisons.

### 4.2 Proposer un don

1. Depuis une demande, bouton « Proposer un don » ; ou depuis **Dons et affectations**, bouton
   « Proposer un don ».
2. Indiquer le matériel, la quantité, la catégorie et une précision facultative.
3. La demande souhaitée est facultative : elle reste une préférence du donateur. Aucune
   affectation n'est créée à cette étape.
4. La proposition apparaît en colonne **Proposé**. Le besoin souhaité, s'il existe, reçoit une
   notification.

### 4.3 Suivre et retirer

- Le donateur suit ses quantités : proposée, retirée, réservée, acceptée (engagée), distribuée,
  reçue et disponible.
- « Retirer des quantités » ne porte que sur les unités libres (hors réservations et
  engagements). Un don peut être partiellement ou totalement retiré ; le statut devient alors
  **Retiré** si plus rien n'est actif.
- Un refus d'affectation par une structure libère les unités : le don passe au statut
  **Refusé** et reste réaffectable par l'administrateur.

### 4.4 Télécharger un reçu

Après la confirmation de réception par la structure destinataire, **Reçus & rapports** affiche
le don dans le tableau des reçus. Le bouton « PDF » télécharge une attestation avec le numéro
`MS-AAAA-NNNNN`, le donateur, les affectations (structure, demande, quantité reçue) et la
traçabilité. Seul le donateur propriétaire ou l'administrateur y accède.

## 5. Parcours de la structure bénéficiaire

### 5.1 Publier et gérer une demande

1. Une fois le compte validé : **Besoins** → « Nouvelle demande ».
2. Intitulé, description, catégorie (six choix), quantité, priorité (basse, normale, haute,
   urgente), région (douze choix) et ville.
3. « Modifier » ajuste la demande ; la quantité ne peut pas descendre sous les unités
   engagées et réservées.
4. Le statut **Satisfaite** est calculé quand les quantités acceptées couvrent la demande. Les
   réservations en attente ne rendent pas la demande satisfaite.
5. « Clôturer » ferme la demande aux nouvelles affectations ; « Réouvrir » la remet ouverte.
   Une demande clôturée peut terminer les affectations déjà acceptées.

### 5.2 Décider d'une affectation

L'administrateur crée l'affectation quantitative ; la structure propriétaire du besoin reçoit
une notification et décide :

- **Accepter** toute la quantité proposée ou une partie ; le reliquat redevient disponible.
- **Refuser** : toute la quantité proposée redevient disponible pour une autre affectation.

Chaque affectation a sa propre décision, unique. Une structure en attente ou une autre
structure ne peut pas décider à sa place.

### 5.3 Confirmer la réception

Après l'enregistrement de la distribution par le responsable logistique, la structure
propriétaire du besoin confirme la réception de chaque affectation :

- quantité reçue entre 0 et la quantité acceptée ;
- réception partielle (y compris 0 unité) : un commentaire explicatif est obligatoire ;
- confirmation unique et horodatée côté serveur ; une deuxième tentative est refusée.

## 6. Parcours de l'administrateur

### 6.1 Valider les comptes et attribuer les rôles

**Administration** liste les structures en attente : « Valider » autorise la publication,
« Refuser » bloque la connexion ; la structure reçoit une notification. Le tableau des comptes
permet d'attribuer un rôle métier (donateur, structure, responsable logistique) et son
périmètre. Le rôle administrateur ne peut jamais être attribué, retiré ou modifié ici ; un
administrateur ne peut pas modifier son propre rôle.

Pour un responsable logistique, le périmètre est une liste de régions séparées par des
virgules, ou le mot `national`. Un périmètre vide n'autorise aucun accès.

### 6.2 Superviser et affecter

1. **Tableau de bord** : quatre indicateurs, dons par catégorie, tableau par région ou par
   structure, dernières opérations.
2. Sur un don avec quantité disponible, « Affecter à une demande » : choisir un besoin ouvert
   de même catégorie (la structure destinataire est toujours le propriétaire du besoin), saisir
   une quantité dans la limite du disponible du don et de la capacité du besoin.
3. L'affectation créée est **En attente d'acceptation** ; elle réserve les unités sans les
   engager. La structure et le donateur sont notifiés.
4. Une affectation encore en attente peut être **Annulée** par l'administrateur.

### 6.3 Optimiser

**Administration** → carte « Optimisation de l'affectation » → « Calculer le plan ». Le plan
prévisualise des couples don → besoin avec quantité, score (proximité 35, adéquation 20,
priorité 45) et justification ; il utilise les quantités disponibles réelles, y compris les
dons dont une affectation a été refusée, et déduit les réservations. « Appliquer le plan »
crée des affectations **en attente d'acceptation**, journalise et notifie ; l'optimiseur
n'accepte jamais à la place d'une structure.

### 6.4 Contrôler et exporter

- **Historique** : journal cloisonné ; l'administrateur voit le journal global. Le journal est
  en ajout seul et ne peut être ni modifié ni supprimé.
- **Reçus & rapports** : le donateur télécharge ses reçus ; l'administrateur accède aux reçus
  et aux exports globaux (liste des dons CSV, synthèse CSV, synthèse PDF). Les exports globaux
  sont réservés à l'administrateur.

## 7. Parcours du responsable logistique

1. **Collecte & distribution** présente les affectations acceptées de son périmètre régional.
2. Sur une affectation **Acceptée**, « Collecte » enregistre la date, le lieu (obligatoire) et
   un commentaire.
3. Sur une affectation **En cours de collecte**, « Distribution » enregistre la date, le lieu
   et un commentaire.
4. La réception est ensuite confirmée par la structure destinataire, pas par le responsable
   logistique.
5. Un périmètre vide ne montre aucune donnée et refuse toute collecte ou distribution ; un
   périmètre régional limite listes, détails, historique et statistiques à ces régions ; la
   valeur `national` couvre toutes les régions.
6. Le responsable logistique ne crée ni don ni besoin, n'affecte pas, n'accepte pas, ne refuse
   pas et ne confirme pas de réception. Le transport physique n'est pas modélisé.
