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
- Suivre chaque don : proposé → accepté → en collecte → distribué → réception confirmée.
- Produire les preuves : historique, reçus PDF, rapports.

## Diapositive 4 — Acteurs et rôles

| Acteur | Ce qu'il fait |
| --- | --- |
| Structure bénéficiaire | publie ses demandes, accepte les dons, confirme la réception |
| Donateur | propose du matériel, organise la collecte, distribue |
| Administrateur | valide les comptes, supervise, optimise les affectations, exporte |

Message : trois rôles, des droits vérifiés côté serveur, aucune action réservée accessible par
l'interface seule.

## Diapositive 5 — Architecture

- **Node.js 22 LTS** exécute le serveur **Hono** ; **PostgreSQL 16** porte les données.
- **React 19 + TypeScript** pour l'interface, compilée par **Vite 6**.
- Séparation nette : `shared` (types), `server` (règles métier), `client` (vues).
- Aucun service payant, aucune clé d'API.

Montrer les diagrammes de cas d'utilisation (`docs/03-uml/cas-utilisation/`) et le scénario de séquence (`docs/03-uml/03-sequence.puml`).

## Diapositive 6 — Modèle de données

- `users` (rôles, structures, statut de validation) et `sessions`.
- `needs` (demandes, quantités) et `donations` (cycle de vie, réception).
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
2. Proposition de don, plafonnée par le reste à couvrir.
3. Collecte (lieu, commentaire), distribution.
4. Reçu PDF dès la réception confirmée.

## Diapositive 9 — Vie d'un don (machine à états)

`proposé → accepté → en collecte → distribué → réception confirmée`

- Transitions interdites si l'étape précédente n'est pas atteinte.
- Droits distincts : acceptation et réception par la structure, collecte et distribution par le
  donateur.
- Chaque transition écrit une ligne dans le journal.

## Diapositive 10 — Tableau de bord

- Demandes ouvertes, satisfaites, volumes demandés/promis/reçus.
- Dons par catégorie ; bascule région / structure.
- Historique des contributions récentes.
- Périmètre automatiquement réduit au rôle connecté.

## Diapositive 11 — Fonctionnalités complémentaires

- Carte interactive (Leaflet + OpenStreetMap), un cercle par région.
- Recommandations : score 0–100 (volume manquant, proximité, ancienneté).
- Notifications sur huit événements.
- Reçus PDF et exports CSV/PDF.
- PWA installable, coquille hors ligne.
- Optimisation de l'affectation : plan prévisualisé puis appliqué.

## Diapositive 12 — Sécurité

- argon2id, sessions serveur, cookie `HttpOnly` + `SameSite=Lax`.
- Contrôle d'origine et `Content-Type` JSON sur les mutations.
- Requêtes préparées, cloisonnement par identifiant de session.
- Exports neutralisés contre l'injection de formules.

## Diapositive 13 — Tests et résultats

- **65 tests automatisés, 0 échec, 387 assertions**.
- TypeScript strict : **0 erreur**.
- Parcours complet vérifié : publication → proposition → acceptation → collecte → distribution
  → réception → reçu.
- Base de démonstration : 5 comptes, 6 demandes, 6 dons, 13 opérations.

## Diapositive 14 — Démonstration (7 minutes)

1. Connexion **structure** : demande « Cahiers et stylos pour 60 élèves », progression.
2. Connexion **donateur** : recommandations, proposition de 100 cahiers.
3. **Structure** : notification, acceptation.
4. **Donateur** : collecte, distribution.
5. **Structure** : réception, reçu PDF.
6. **Historique** : cinq opérations datées.
7. **Administrateur** : validation d'un compte, plan d'affectation appliqué.
8. **Mobile** : largeur téléphone, installation PWA.

## Diapositive 15 — Limites et perspectives

- Prototype local, non hébergé publiquement ; procédure de déploiement documentée.
- PostgreSQL en instance unique, notifications internes, pas de réinitialisation de mot de passe.
- Perspectives : HTTPS + sauvegardes, e-mails transactionnels, photos du matériel, optimisation
  par programmation linéaire.

## Diapositive 16 — Conclusion

- Les cinq modules obligatoires et les six fonctionnalités complémentaires sont livrés.
- La traçabilité est assurée de la demande jusqu'au reçu.
- Le prototype est installable, testé et documenté.

**Questions.**

---

## Notes pour l'orateur

- Ne pas lire les diapositives : chacune porte un message, les détails sont dans les documents.
- Garder la démonstration sur des données de démonstration non modifiées ; si un compte a changé
  de statut, recréer la base PostgreSQL (`DROP`/`CREATE DATABASE madrassa`) avant la soutenance.
- Prévoir un repli si le réseau manque : la carte affiche les cercles sans les tuiles, et les
  exports PDF fonctionnent hors ligne.
- Chronométrer la démonstration : 45 secondes par écran environ, sans revenir en arrière.
