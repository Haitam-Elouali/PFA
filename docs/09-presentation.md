# Présentation de démonstration

Support de soutenance (15 minutes : 8 min de présentation, 7 min de démonstration).
Chaque diapositive indique le message à retenir et, le cas échéant, l'écran à montrer.

---

## Diapositive 1 — Titre

**MadrassaSolidarité** — plateforme de gestion et de distribution des dons de matériel scolaire.

- Projet de fin d'année, filière 5IIR DDSI
- Encadrante : Dr Samiya Qanoune
- Nom des étudiants, date de soutenance

## Diapositive 2 — Problématique

- Des besoins réels dans les écoles rurales, des donateurs motivés, mais aucune coordination.
- Les collectes s'organisent dans l'urgence, sans traçabilité jusqu'à la remise.
- Question posée : comment centraliser l'offre et la demande et garantir le suivi de chaque don ?

## Diapositive 3 — Objectifs

- Publier un besoin en matériel en moins d'une minute.
- Mettre en relation donateur et structure selon la proximité et l'urgence.
- Suivre chaque don : proposé → affectation par l'administrateur → acceptation, acceptation
  partielle ou refus par la structure → collecte → distribution → réception confirmée par
  affectation.
- Produire les preuves : historique, reçus PDF, rapports.

## Diapositive 4 — Profils et rôles

| Profil | Ce qu'il fait |
| --- | --- |
| Visiteur | consulte les besoins, la carte et les détails en lecture seule ; crée un compte donateur ou structure ; se connecte |
| Donateur | propose du matériel avec besoin souhaité facultatif, retire les quantités libres, suit les quantités et télécharge ses reçus |
| Structure bénéficiaire | publie ses demandes priorisées, accepte tout ou partie ou refuse une affectation, confirme la réception une fois par affectation |
| Responsable logistique | enregistre la collecte et la distribution dans son périmètre régional ; ne crée ni don ni besoin, n'affecte pas, n'accepte pas, ne réceptionne pas |
| Administrateur | valide les comptes, attribue rôles et périmètres, crée et annule les affectations, optimise, supervise le journal et les exports |

Message : cinq profils, quatre rôles authentifiés, des droits vérifiés côté serveur ; le rôle
administrateur n'est jamais accessible par inscription publique.

## Diapositive 5 — Architecture

- **Node.js 22 LTS** exécute le serveur **Hono** ; **PostgreSQL 16** porte les données.
- **React 19 + TypeScript** pour l'interface, compilée par **Vite 6**.
- Séparation nette : `shared` (types), `server` (règles métier), `client` (vues).
- Aucun service payant, aucune clé d'API.

Montrer les diagrammes de cas d'utilisation (`docs/03-uml/cas-utilisation/`), le diagramme de
classes, la séquence et le cycle de vie de l'affectation (`docs/03-uml/`).

## Diapositive 6 — Modèle de données

- Sept tables : `users`, `sessions`, `needs`, `donations`, `affectations`, `operations`,
  `notifications`.
- `users` (rôles, statut de validation, périmètre logistique) et `sessions`.
- `needs` (demandes, quantité, priorité, statut calculé à partir des affectations).
- `donations` (quantité proposée, quantité retirée, statut global calculé).
- `affectations` (quantité proposée, acceptée, reçue, statut propre, quatre dates) : un don
  peut être réparti sur plusieurs besoins, un besoin recevoir plusieurs dons.
- `operations` : journal en ajout seul (trigger SQL, clés `RESTRICT`).
- `notifications` : messages internes par utilisateur.

## Diapositive 7 — Parcours structure

1. Inscription → compte **en attente**.
2. Validation par l'administrateur → notification.
3. Publication d'une demande priorisée (catégorie, quantité, région, priorité).
4. Réception d'une affectation proposée par l'administrateur : accepter tout ou partie ou
   refuser.
5. Confirmation de réception horodatée, une seule fois par affectation.

## Diapositive 8 — Parcours donateur

1. Consultation des besoins (filtres recherche, région, catégorie, priorité, statut), carte,
   recommandations (score 50 / 30 / 20).
2. Proposition de don avec besoin souhaité facultatif ; retrait des quantités libres.
3. Suivi : l'administrateur crée l'affectation, la structure accepte ou refuse, le responsable
   logistique collecte puis distribue.
4. Reçu PDF dès la réception confirmée par la structure.

## Diapositive 9 — Cycle d'un don et d'une affectation

Affectation : `EN_ATTENTE_ACCEPTATION → ACCEPTEE → EN_COURS_COLLECTE → DISTRIBUEE →
RECEPTION_CONFIRMEE` ou `RECEPTION_PARTIELLE` ; branches `REFUSEE` et `ANNULEE` depuis l'attente.

Statut global du don (calculé, neuf valeurs) : `proposé`, `en attente d'acceptation`, `accepté`,
`en collecte`, `distribué`, `réception partielle`, `réceptionné`, `refusé`, `retiré`.

- Un refus ou une annulation libère les quantités : le don reste réaffectable.
- `réceptionné` exige toutes les unités résolues, sans disponible ni réservation.
- Transitions interdites hors séquence (409), acteur non autorisé ou hors périmètre (403).
- Chaque transition écrit une ligne dans le journal.

## Diapositive 10 — Tableau de bord

- Demandes ouvertes, satisfaites, volumes demandés, réservés, acceptés, distribués et reçus.
- Dons par catégorie ; bascule région / structure.
- Historique des contributions récentes.
- Périmètre automatiquement réduit au rôle connecté (régional pour la logistique ; vide = aucun
  accès ; `national` explicite pour tout le territoire).

## Diapositive 11 — Fonctionnalités complémentaires

- Carte interactive (Leaflet + OpenStreetMap), un cercle par région.
- Recommandations : score 0–100 (volume restant 50, proximité 30, ancienneté 20).
- Notifications à chaque étape (validation, proposition, affectation, décision, collecte,
  distribution, réception).
- Reçus PDF et exports CSV/PDF globaux réservés à l'administrateur.
- Optimisation : score 35 / 20 / 45 (proximité, adéquation, priorité), plan prévisualisé puis
  appliqué en affectations en attente.

## Diapositive 12 — Sécurité

- argon2id, sessions serveur, cookie `HttpOnly` + `SameSite=Lax`.
- Contrôle d'origine et `Content-Type` JSON sur les mutations.
- Requêtes préparées, rôles, propriété et périmètres vérifiés côté serveur.
- Journal append-only protégé par trigger et clés `RESTRICT`.
- Exports neutralisés contre l'injection de formules.

## Diapositive 13 — Tests et résultats

- **65 tests exécutés, 65 réussis** avec PostgreSQL 16.10 : 30 tests d'API, 7 tests de
  fonctionnalités, 21 tests d'algorithmes, 7 tests de règles.
- TypeScript strict : **0 erreur** ; build client Vite 6 OK.
- Parcours complet : publication → proposition → affectation → décision → collecte →
  distribution → réception par affectation → reçu.
- Base de démonstration : 6 comptes, 6 demandes, 8 dons, 6 affectations, 23 opérations.

## Diapositive 14 — Démonstration (7 minutes)

1. Connexion **structure** : demande « Cahiers et stylos pour 60 élèves », progression.
2. Connexion **donateur** : recommandations, proposition de 100 cahiers.
3. **Administrateur** : création d'une affectation quantitative à la demande.
4. **Structure** : notification reçue, acceptation tout ou partie (ou refus).
5. **Responsable logistique** : enregistrement de la collecte puis de la distribution dans son
   périmètre.
6. **Structure** : confirmation de la réception de l'affectation, puis **Reçus & rapports** →
   reçu PDF.
7. **Administrateur** : historique, validation du compte en attente, « Calculer le plan » et
   « Appliquer le plan » ; les affectations restent en attente de décision.
8. **Mobile** : affichage adapté en largeur téléphone (390 px).

## Conclusion

La plateforme sépare clairement la proposition de don, l'affectation quantitative par
l'administrateur, l'acceptation ou le refus par la structure, la collecte et la distribution
par le responsable logistique dans son périmètre, et la confirmation unique de réception par la
structure. L'historique est en ajout seul et les quantités sont calculées côté serveur.
