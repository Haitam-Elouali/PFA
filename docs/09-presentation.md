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
- Suivre chaque don : proposé → accepté (ou refusé / retiré) → affectation → en collecte →
  distribué → réception confirmée par affectation.
- Produire les preuves : historique, reçus PDF, rapports.

## Diapositive 4 — Acteurs et rôles

| Acteur | Ce qu'il fait |
| --- | --- |
| Structure bénéficiaire | publie ses demandes priorisées, accepte tout ou partie ou refuse une affectation, confirme la réception une fois par affectation |
| Donateur | propose du matériel, retire ses quantités libres, suit et télécharge ses reçus |
| Responsable logistique | coordonne la collecte, enregistre et suit les étapes de collecte et de distribution |
| Administrateur | valide les comptes, supervise, affecte les dons aux besoins, optimise les affectations, exporte |

Message : quatre rôles, des droits vérifiés côté serveur, aucune action réservée accessible par
l'interface seule.

## Diapositive 5 — Architecture

- **Node.js 22 LTS** exécute le serveur **Hono** ; **PostgreSQL 16** porte les données.
- **React 19 + TypeScript** pour l'interface, compilée par **Vite 6**.
- Séparation nette : `shared` (types), `server` (règles métier), `client` (vues).
- Aucun service payant, aucune clé d'API.

Montrer les diagrammes de cas d'utilisation (`docs/03-uml/cas-utilisation/`) et le scénario de séquence (`docs/03-uml/03-sequence.puml`).

## Diapositive 6 — Modèle de données

- Sept tables : `users`, `sessions`, `needs`, `donations`, `affectations`, `operations`,
  `notifications`.
- `users` (rôles, structures, statut de validation) et `sessions`.
- `needs` (demandes, quantités, priorité), `donations` (quantité proposée, quantité retirée, statut calculé), `affectations` (quantité proposée, acceptée, reçue, statut propre, dates)
  et `affectations` (quantité affectée, quantité reçue, réception par affectation).
- `operations` : journal append-only, source de l'historique et des reçus.
- `notifications` par utilisateur.
- Quantités engagées et reçues recalculées par sous-requête : pas de désynchronisation possible.

## Diapositive 7 — Parcours structure

1. Inscription → compte **en attente**.
2. Validation par l'administrateur → notification.
3. Publication d'une demande (catégorie, quantité, région, ville).
4. Acceptation d'un don, puis confirmation de réception horodatée.

## Diapositive 8 — Parcours donateur

1. Consultation des besoins (filtres, carte, recommandations).
2. Proposition de don avec besoin souhaité facultatif ; retrait des quantités libres ; affectation par l'administrateur puis acceptation totale ou partielle ou refus par la structure.
3. Suivi : acceptation par la structure, affectation par l'administrateur puis collecte et
   distribution enregistrées par le responsable logistique.
4. Reçu PDF dès la réception confirmée par la structure.

## Diapositive 9 — Vie d'un don (machine à états)

`proposé → accepté → affectation → en collecte → distribué → réception par affectation`
`proposé → refusé (structure)` · `proposé → retiré (donateur)`

- Transitions interdites si l'étape précédente n'est pas atteinte (code 409).
- Droits distincts : acceptation, refus et réception par la structure propriétaire ; retrait par
  le donateur avant acceptation ; affectation par l'administrateur ; collecte et distribution par
  le responsable logistique.
- La réception est unique par affectation et horodatée côté serveur.
- Chaque transition écrit une ligne dans le journal.

## Diapositive 10 — Tableau de bord

- Demandes ouvertes, satisfaites, volumes demandés/promis/reçus.
- Dons par catégorie ; bascule région / structure.
- Historique des contributions récentes.
- Périmètre automatiquement réduit au rôle connecté.

## Diapositive 11 — Fonctionnalités complémentaires

- Carte interactive (Leaflet + OpenStreetMap), un cercle par région.
- Recommandations : score 0–100 (volume manquant, proximité, ancienneté).
- Notifications à chaque étape (acceptation, refus/retrait, affectation, collecte,
  distribution, réception).
- Reçus PDF et exports CSV/PDF.
- Optimisation de l'affectation : plan prévisualisé puis appliqué.

## Diapositive 12 — Sécurité

- argon2id, sessions serveur, cookie `HttpOnly` + `SameSite=Lax`.
- Contrôle d'origine et `Content-Type` JSON sur les mutations.
- Requêtes préparées, cloisonnement par identifiant de session.
- Exports neutralisés contre l'injection de formules.

## Diapositive 13 — Tests et résultats

- **65 cas de tests alignés sur la version 3.2** (suite à relancer avec `npm test`).
- TypeScript strict : **0 erreur** ; build client Vite 6 OK.
- Parcours complet : publication → proposition → acceptation → affectation → collecte →
  distribution → réception par affectation → reçu.
- Base de démonstration : 6 comptes, 7 demandes, 7 dons, 3 affectations, 18 opérations.

## Diapositive 14 — Démonstration (7 minutes)

1. Connexion **structure** : demande « Cahiers et stylos pour 60 élèves », progression.
2. Connexion **donateur** : recommandations, proposition de 100 cahiers.
3. **Structure** : notification, acceptation tout ou partie.
4. **Administrateur** : affectation à la demande. **Responsable logistique** : collecte et
   distribution enregistrées.
5. **Structure** : confirmation de réception de l'affectation, reçu PDF.
6. **Historique** : six opérations datées.
7. **Administrateur** : validation d'un compte, plan d'affectation appliqué.
8. **Mobile** : affichage adapté en largeur téléphone.

## Diapositive 15 — Limites et perspectives

- Prototype local, non hébergé publiquement ; procédure de déploiement documentée.
- PostgreSQL en instance unique, notifications internes, pas de réinitialisation de mot de passe.
- Perspectives : HTTPS + sauvegardes, e-mails transactionnels, photos du matériel, optimisation
  par programmation linéaire.

## Diapositive 16 — Conclusion

- Les cinq modules obligatoires et les cinq fonctionnalités complémentaires sont livrés.
- La traçabilité est assurée de la demande jusqu'au reçu.
- Le prototype est testé et documenté.

**Questions.**

---

## Notes pour l'orateur

- Ne pas lire les diapositives : chacune porte un message, les détails sont dans les documents.
- Garder la démonstration sur des données de démonstration non modifiées ; si un compte a changé
  de statut, recréer la base PostgreSQL (`DROP`/`CREATE DATABASE madrassa`) avant la soutenance.
- Prévoir un repli si le réseau manque : la carte affiche les cercles sans les tuiles, et les
  exports PDF fonctionnent hors ligne.
- Chronométrer la démonstration : 45 secondes par écran environ, sans revenir en arrière.
