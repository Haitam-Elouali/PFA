# Rapport final

## 1. Rappel du sujet

Concevoir et développer une plateforme numérique permettant de centraliser les besoins en
matériel scolaire, de faciliter la mise en relation entre donateurs et structures bénéficiaires
et d'assurer la traçabilité des dons jusqu'à leur distribution.

## 2. Réponse apportée

**MadrassaSolidarité** est une application web complète, exécutée par Node.js 22 avec
PostgreSQL 16, qui
couvre les cinq modules obligatoires et les six fonctionnalités complémentaires du sujet.

### 2.1 Modules obligatoires

| Module | Réalisation |
| --- | --- |
| 1 — Utilisateurs | inscription en trois profils, argon2id, sessions serveur, profils modifiables, validation des structures par l'administrateur |
| 2 — Besoins | publication, modification, filtres (recherche, région, catégorie, statut), satisfaction automatique, clôture |
| 3 — Dons | proposition avec ou sans demande, plafonnement par le reste à couvrir, machine à états à quatre statuts |
| 4 — Collecte et distribution | collecte avec lieu et commentaire, distribution, confirmation de réception horodatée, journal complet |
| 5 — Tableau de bord | quatre indicateurs (ouvertes, satisfaites, unités demandées, unités reçues), graphique par catégorie, bascule région / structure, flux des opérations |

### 2.2 Fonctionnalités complémentaires

| Fonctionnalité | Réalisation |
| --- | --- |
| Cartographie interactive | carte Leaflet, un cercle par région proportionnel au volume, couleur selon la couverture, filtre par catégorie, fiche régionale |
| Recommandation | score 0–100 (volume manquant, proximité haversine, ancienneté), six suggestions expliquées |
| Notifications | table dédiée, huit événements (inscription, validation, refus, demande, proposition, acceptation, collecte, réception), cloche avec compteur et marquage lu |
| Reçus et rapports | reçu PDF par don réceptionné, liste des dons en CSV, synthèse en CSV et PDF, périmètre respecté |
| Application mobile | PWA installable : manifeste, service worker (réseau d'abord sur le build), icônes générées, mise en page mobile |
| Optimisation de l'affectation | moteur de score, plan glouton prévisualisé, application journalisée, notifications aux deux parties |

## 3. Choix structurants

1. **Une chaîne standard** : Node.js 22 exécute le serveur Hono, PostgreSQL 16 porte les
   données, Vite 6 construit le client et `node:test` exécute la suite — quatre outils connus,
   sans dépendance à un runtime propriétaire.
2. **Règles métier côté serveur** : l'interface ne fait qu'afficher les actions autorisées ;
   toute décision (transition, quantité, propriété) est reprise et vérifiée par l'API.
3. **Traçabilité par journal** : chaque transition écrit une ligne dans `operations`, avec
   acteur, lieu, note et date. L'historique et les reçus en découlent.
4. **Calculs dérivés plutôt que dupliqués** : les quantités engagées et reçues d'une demande
   sont recalculées par sous-requête, ce qui interdit les désynchronisations.
5. **Algorithmes isolés et testables** : `matching.ts` ne dépend ni du HTTP ni de la base ; il
   est couvert par 13 tests unitaires.
6. **Fonctionnalités complémentaires sans service payant** : Leaflet + OpenStreetMap, pdf-lib,
   génération d'icônes maison.

## 4. Difficultés rencontrées et solutions

| Difficulté | Solution |
| --- | --- |
| Vérifier les mutations sans framework d'authentification | middleware `Origin` + `Content-Type` JSON, testé explicitement |
| Empêcher les dépassements de quantité | contrôle à la proposition **et** à l'acceptation, plus refus de réduction sous les engagements |
| Traçabilité sans duplication d'état | table `operations` en append-only, statut du don conservé comme source de vérité |
| Carte indisponible hors ligne | les cercles et les fiches régionales sont rendus côté client à partir de l'API ; seules les tuiles nécessitent le réseau |
| PDF sans dépendance système | pdf-lib, avec normalisation des caractères hors WinAnsi |
| Cohérence des exports | une seule fonction de périmètre réutilisée par les listes, les statistiques et les exports |
| Bundle figé après mise à jour | stratégie réseau d'abord pour `/build/*` dans le service worker |

## 5. Résultats

- **65 tests automatisés, 0 échec, 387 assertions.**
- **TypeScript strict : 0 erreur.**
- **Bundle client** : 907 Ko de JavaScript et 47,4 Ko de CSS minifiés (Vite 6).
- **Base de démonstration** (seed) : 5 comptes, 6 demandes, 6 dons, 13 opérations, notifications.
- **Re-vérification** : 61 contrôles HTTP, 21 contrôles de schéma, 10 vues admin / 9 structure /
  9 donateur, mobile 390 px — 0 échec.
- **Temps de réponse** observé sur la base de démonstration : quelques millisecondes par
  requête (PostgreSQL local).

## 5 bis. Livrables

| Livrable | Fichier |
| --- | --- |
| Cahier des charges | `docs/01-cahier-des-charges.pdf` (source LaTeX `.tex`) |
| Diagrammes UML et modèle de données | `docs/03-uml/` (12 diagrammes de cas d'utilisation, 1 diagramme de classes, 1 diagramme de séquence) |
| Maquettes | `docs/04-maquettes.md` |
| Code source documenté | `src/`, `README.md` |
| Plateforme fonctionnelle | `npm run dev` |
| Base de démonstration | seed automatique dans la base PostgreSQL `madrassa` |
| Documentation technique et guide | `docs/06-...`, `docs/05-...` |
| Rapport de tests | `docs/07-rapport-de-tests.md` |
| Rapport final et présentation | `docs/08-rapport-final.md`, `docs/09-presentation.md` |

## 6. Limites et perspectives

**Limites assumées**

- Prototype non hébergé publiquement ; la procédure de déploiement (HTTPS, reverse proxy,
  sauvegarde) est documentée dans `06-documentation-technique.md`.
- PostgreSQL en instance unique, sans réplication ni bascule automatique.
- Notifications dans l'application uniquement.
- Pas de réinitialisation de mot de passe, ni de pièce jointe, ni de messagerie interne.
- Diagrammes fournis en sources PlantUML et exportés en PNG (`docs/03-uml/png/`).

**Perspectives**

1. Déploiement HTTPS (obligatoire pour installer la PWA) et sauvegarde automatique de la base.
2. Envoi d'e-mails transactionnels pour les notifications.
3. Réinitialisation de mot de passe et double authentification pour les administrateurs.
4. Photos du matériel et bons de livraison signés.
5. Optimisation de l'affectation par programmation linéaire, avec priorités paramétrables.
6. Tableau de bord exportable et indicateurs historiques (évolution mensuelle).

## 7. Scénario de démonstration (10 minutes)

1. **Connexion structure** (`ecole@madrassa.ma`) : tableau de bord, demande « Cahiers et stylos
   pour 60 élèves », progression 150/300.
2. **Connexion donateur** (`donateur@madrassa.ma`) : carte des besoins, sélection d'une région,
   recommandations (score et distance), proposition de 100 cahiers sur la demande.
3. **Retour structure** : notification reçue, acceptation du don avec un lieu.
4. **Donateur** : collecte puis distribution.
5. **Structure** : confirmation de réception, puis **Reçus & rapports** → reçu PDF.
6. **Historique** : cinq opérations horodatées pour ce don.
7. **Administrateur** (`admin@madrassa.ma`) : validation du compte en attente, puis
   « Calculer le plan » et « Appliquer le plan » sur le don de papier non affecté.
8. **Mobile** : affichage en largeur téléphone, installation de la PWA depuis le navigateur.

## 8. Conclusion

La plateforme répond aux objectifs du sujet : elle centralise les demandes, organise la mise en
relation, suit chaque don jusqu'à sa réception et produit les documents attendus. Les
fonctionnalités complémentaires ont été ajoutées sans dégrader la lisibilité du cœur métier, et
la campagne de tests (65 cas) documente précisément ce qui est garanti et ce qui reste à
approfondir.
