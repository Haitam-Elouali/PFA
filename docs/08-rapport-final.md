# Rapport final

## 1. Rappel du sujet

Concevoir et développer une plateforme numérique permettant de centraliser les besoins en
matériel scolaire, de faciliter la mise en relation entre donateurs et structures bénéficiaires
et d'assurer la traçabilité des dons jusqu'à leur distribution.

## 2. Réponse apportée

**MadrassaSolidarité** est une application web complète, exécutée par Node.js 22 avec
PostgreSQL 16, qui
couvre les cinq modules obligatoires et les cinq fonctionnalités complémentaires du sujet.

### 2.1 Modules obligatoires

| Module | Réalisation |
| --- | --- |
| 1 — Utilisateurs | cinq profils (visiteur non authentifié et quatre rôles) ; inscription publique limitée à donateur et structure ; argon2id, sessions serveur, profils modifiables, validation des structures et attribution des rôles et périmètres par l'administrateur |
| 2 — Besoins | publication priorisée, modification, filtres (recherche, région, catégorie, priorité, statut), satisfaction automatique, clôture et réouverture |
| 3 — Dons et affectations | proposition avec besoin souhaité facultatif, retrait des quantités libres, affectation créée par l'administrateur, acceptation totale ou partielle ou refus par la structure, annulation ; neuf statuts de don calculés depuis les huit statuts d'affectation |
| 4 — Collecte et distribution | affectation quantitative par l'administrateur (plusieurs-à-plusieurs), collecte et distribution coordonnées et enregistrées par le responsable logistique, confirmation de réception unique et horodatée par affectation par la structure destinataire, journal complet |
| 5 — Tableau de bord | quatre indicateurs (ouvertes, satisfaites, unités demandées, unités reçues), graphique par catégorie, bascule région / structure, flux des opérations, chaque rôle limité à son périmètre (régional pour le responsable logistique) |

### 2.2 Fonctionnalités complémentaires

| Fonctionnalité | Réalisation |
| --- | --- |
| Cartographie interactive | carte Leaflet, un cercle par région proportionnel au volume, couleur selon la couverture, filtre par catégorie, fiche régionale |
| Recommandation | score 0–100 (volume manquant, proximité haversine, ancienneté), six suggestions expliquées |
| Notifications | table dédiée (inscription, validation, refus de compte, demande, proposition, acceptation, refus/retrait, affectation, collecte, distribution, réception), cloche avec compteur et marquage lu |
| Reçus et rapports | reçu PDF par don réceptionné, liste des dons en CSV, synthèse en CSV et PDF, périmètre respecté |
| Optimisation de l'affectation | score 35 / 20 / 45 sur les dons à quantité disponible réelle (y compris après refus), besoins ouverts avec réservations déduites, plan glouton avec quantités partielles et motifs des dons non affectés, prévisualisation puis application en affectations en attente, journalisation et notifications aux deux parties |

## 3. Choix structurants

1. **Une chaîne standard** : Node.js 22 exécute le serveur Hono, PostgreSQL 16 porte les
   données, Vite 6 construit le client et `node:test` exécute la suite — quatre outils connus,
   sans dépendance à un runtime propriétaire.
2. **Règles métier côté serveur** : l'interface ne fait qu'afficher les actions autorisées ;
   toute décision (transition, quantité, propriété) est reprise et vérifiée par l'API.
3. **Traçabilité par journal** : chaque transition écrit une ligne dans `operations`, avec
   acteur, lieu, note et date. L'historique et les reçus en découlent.
4. **Calculs dérivés plutôt que dupliqués** : les quantités engagées et reçues d'une demande
   sont recalculées par sous-requête (quantités acceptées, quantités reçues sur les
   affectations), ce qui interdit les désynchronisations.
5. **Algorithmes isolés et testables** : `matching.ts` ne dépend ni du HTTP ni de la base ; il
   est couvert par 21 tests unitaires.
6. **Fonctionnalités complémentaires sans service payant** : Leaflet + OpenStreetMap, pdf-lib,
   génération d'icônes maison.

## 4. Difficultés rencontrées et solutions

| Difficulté | Solution |
| --- | --- |
| Vérifier les mutations sans framework d'authentification | middleware `Origin` + `Content-Type` JSON, testé explicitement |
| Empêcher les dépassements de quantité | contrôle à la création de l'affectation (quantité disponible du don, reste à couvrir du besoin réservations déduites) et à l'acceptation (quantité acceptée), avec verrouillage de ligne dans une transaction ; refus de réduction sous les engagements et réservations |
| Réception d'un don réparti entre plusieurs structures | table `affectations` (sept tables) portant quantité affectée, quantité reçue et date de confirmation de réception ; confirmation unique par affectation |
| Coordination logistique sans transport physique | le responsable logistique coordonne et enregistre la collecte et la distribution dans la plateforme ; le transport physique reste hors périmètre et est signalé comme limite |
| Traçabilité sans duplication d'état | table `operations` en append-only (trigger SQL et clés `RESTRICT`), statut global du don calculé depuis ses affectations et sa quantité disponible |
| Carte indisponible hors ligne | les cercles et les fiches régionales sont rendus côté client à partir de l'API ; seules les tuiles nécessitent le réseau |
| PDF sans dépendance système | pdf-lib, avec normalisation des caractères hors WinAnsi |
| Cohérence des exports | une seule fonction de périmètre réutilisée par les listes, les statistiques et les exports |

## 5. Résultats

- **Tests exécutés le 28 décembre 2026** : 65 / 65 réussis avec PostgreSQL 16.10
  (30 tests d'API, 7 tests de fonctionnalités, 21 tests d'algorithmes, 7 tests de règles).
- **TypeScript strict : 0 erreur.**
- **Bundle client** : compilé par Vite 6 (`npm run build`).
- **Base de démonstration** (seed) : 6 comptes, 6 demandes, 8 dons, 6 affectations, 23
  opérations, 3 notifications.
- **Interfaces** : build compilé et parcouru par rôle avec le jeu de démonstration ; les
  captures du rapport proviennent de cette version.

## 5 bis. Livrables

| Livrable | Fichier |
| --- | --- |
| Cahier des charges | `docs/01-cahier-des-charges.pdf` (source LaTeX `.tex`) |
| Diagrammes UML et modèle de données | `docs/03-uml/` (6 diagrammes de cas d'utilisation, 1 diagramme de classes, 1 diagramme de séquence, 1 diagramme d'états) |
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

1. Déploiement HTTPS et sauvegarde automatique de la base.
2. Envoi d'e-mails transactionnels pour les notifications.
3. Réinitialisation de mot de passe et double authentification pour les administrateurs.
4. Photos du matériel et bons de livraison signés.
5. Optimisation de l'affectation par programmation linéaire, avec priorités paramétrables.
6. Tableau de bord exportable et indicateurs historiques (évolution mensuelle).

## 7. Scénario de démonstration (10 minutes)

1. **Connexion structure** (`ecole@madrassa.ma`) : tableau de bord, demande « Cahiers et stylos
   pour 60 élèves », progression 100/300.
2. **Connexion donateur** (`donateur@madrassa.ma`) : carte des besoins, sélection d'une région,
   recommandations (score et distance), proposition de 100 cahiers sur la demande.
3. **Administrateur** (`admin@madrassa.ma`) : affectation d'une quantité du don à la demande ;
   la structure est notifiée et l'affectation est en attente d'acceptation.
4. **Retour structure** : notification reçue, acceptation tout ou partie ou refus de
   l'affectation ; le reliquat ou le refus libère des quantités réaffectables.
5. **Responsable logistique** (`logistique@madrassa.ma`) : enregistrement de la collecte puis
   de la distribution dans son périmètre.
6. **Structure** : confirmation de la réception de l'affectation, puis **Reçus & rapports** →
   reçu PDF.
7. **Historique** : opérations horodatées pour ce don (proposition, affectation, acceptation,
   collecte, distribution, réception).
8. **Administrateur** : validation du compte en attente, puis « Calculer le plan » et
   « Appliquer le plan » ; les affectations créées restent en attente de décision.
8. **Mobile** : affichage adapté en largeur téléphone (390 px).

## 8. Conclusion

La plateforme répond aux objectifs du sujet : elle centralise les demandes, organise la mise en
relation, suit chaque don jusqu'à sa réception et produit les documents attendus. Les
fonctionnalités complémentaires ont été ajoutées sans dégrader la lisibilité du cœur métier, et
la campagne de tests (65 cas pour la version 3.2) documente précisément ce qui est garanti et
ce qui reste à approfondir.
