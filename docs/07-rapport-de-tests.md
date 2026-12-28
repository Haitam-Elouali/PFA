# Rapport de tests

## 1. Objectif et stratégie

Vérifier que la plateforme respecte les règles métier du modèle 3.2 :

- la séparation entre la **proposition de don**, l'**affectation** créée par l'administrateur
  et la **décision** de la structure (accepter tout ou partie ou refuser) ;
- les statuts d'affectation (`en_attente_acceptation`, `acceptee`, `refusee`,
  `en_cours_collecte`, `distribuee`, `reception_confirmee`, `reception_partielle`, `annulee`)
  et les statuts de don calculés ;
- les quantités calculées côté serveur : proposée, réservée, engagée, réceptionnée,
  disponible ;
- la priorité des besoins (basse 10, normale 20, haute 30, urgente 45), les scores de
  recommandation (50 / 30 / 20) et d'optimisation (35 / 20 / 45) ;
- la matrice de rôles et le périmètre régional du responsable logistique ;
- les exports globaux réservés à l'administrateur et les reçus privés ;
- la sécurité : session, origine, type de contenu, requêtes préparées, concurrence.

Quatre fichiers de tests sont utilisés :

1. **Tests d'API** (`tests/api.test.ts`, 23 cas) : appels directs
   `api.request('http://localhost/api/...')` avec cookies et en-têtes réels, sur une base
   PostgreSQL jetable.
2. **Tests de fonctionnalités** (`tests/features.test.ts`, 7 cas) : carte publique,
   recommandations, notifications, optimisation, sécurité et concurrence.
3. **Tests unitaires d'algorithmes** (`tests/matching.test.ts`, 20 cas) : fonctions pures,
   sans base ni HTTP.
4. **Tests de règles d'affichage** (`tests/rules.test.ts`, 6 cas) : helpers de statut calculé
   et de quantités.

## 2. Environnement d'exécution

| Élément | Valeur |
| --- | --- |
| Runtime | Node.js 22.24 |
| Base | PostgreSQL 16, base `madrassa_test` recréée par `tests/setup.ts` |
| Runner | `node:test` (`--test --test-concurrency=1`), assertions `node:assert` |
| Origine simulée | `http://localhost` |
| Comptes | créés par insertion directe, mot de passe `Password123` haché en argon2id |
| Commande complète | `npm test` |
| Commande unitaire sans base | `node --import tsx --test tests/matching.test.ts tests/rules.test.ts` |

## 3. Résultat global

```
56 cas recensés (23 api + 7 features + 20 matching + 6 rules)
Tests unitaires (matching + rules, sans base) : 26 exécutés, 26 réussis (0 échec)
Tests d'API et de fonctionnalités (api + features) : 30 cas écrits, non exécutés
npm run typecheck → 0 erreur
npm run build → client compilé par Vite 6 (main.js 928 Ko, main.css 61,4 Ko)
```

> **Exécution de la suite.** Les tests unitaires ont été exécutés et réussissent.
> `npm test` échoue au démarrage de `tests/setup.ts` avec
> `connect ECONNREFUSED 127.0.0.1:5432` : aucun serveur PostgreSQL n'est démarré dans
> l'environnement de rédaction. Les 30 tests d'API et de fonctionnalités sont écrits pour le
> nouveau modèle mais n'ont pas été exécutés ; leurs résultats ne sont pas affirmés ici.

## 4. Détail par suite

### 4.1 Modules obligatoires — `tests/api.test.ts` (23 tests, non exécutés)

| Scénario | Suite | Vérifie |
| --- | --- | --- |
| 1 | Lecture anonyme | `/api/session` sans utilisateur ; `/api/needs`, `/api/map`, `/api/referentials` publics ; 401 sur les routes protégées |
| 2 | Inscription | Donateur actif + cookie ; structure `en_attente` bloquée à la publication (403) |
| 3 | Validation | Seul l'admin valide (403 sinon) ; la structure validée publie (201) |
| 4 | Validation des champs | E-mail et mot de passe refusés (400), doublon (409), mauvais login (401), déconnexion (401 ensuite) |
| 5 | Rôles métier | Attribution logistique + périmètre normalisé, région inconnue 400, auto-modification 400, cible admin 403, structure passe `en_attente`, rôle `admin` refusé (400) |
| 6 | Besoins | Publication priorisée, filtres région / catégorie / priorité / recherche, priorité invalide 400, donateur refusé (403) |
| 7 | Propriété | Modification et statut refusés à une autre structure et à l'admin (403), modification par le propriétaire (200) |
| 8 | Quantités | Quantité sous engagements + réservations refusée (400), `satisfaite` manuelle refusée (400), réduction valide (200) |
| 9 | Statut calculé | `satisfaite` automatique quand les quantités acceptées couvrent le besoin, rouvre si la quantité augmente, clôture et réouverture par la structure |
| 10 | Proposition | Don `propose`, besoin souhaité sans affectation ni réservation |
| 11 | Contrôles du don | Structure et admin refusés (403), besoin clôturé 400, besoin inconnu 404, quantité 0 et catégorie invalide 400 |
| 12 | Affectation | Rôles non admin 403 ; création admin 201, quantité réservée, disponible recalculée, statut `en_attente_acceptation` |
| 13 | Plafonds | Catégorie différente 400, demande clôturée 409, plafond du don 400, plafond du besoin 400, quantité nulle 400, inconnus 404 |
| 14 | Décision | Autres comptes 403, quantité acceptée supérieure 400 ; acceptation partielle : reliquat libéré, quantités et besoin recalculés ; seconde décision 409 |
| 15 | Refus et annulation | Refus avec motif, quantités libérées ; annulation admin seulement ; double annulation 409 ; annulation après acceptation 409 |
| 16 | Retrait | Rôles 403 ; retrait des quantités libres uniquement (400 au-delà), statut `retire` quand tout est retiré, réservations protégées |
| 17 | Cycle complet | Acceptation, collecte, distribution, réception ; six opérations dans l'historique ; don `receptionne`, besoin `satisfaite` |
| 18 | Étapes et rôles | Collecte/distribution/réception hors séquence 409, mauvais rôles 403, étapes rejouées 409 |
| 19 | Réception | Structure propriétaire seulement (403), bornes 0..acceptée (400), partielle sans note 400, partielle motivée 200, seconde réception 409, complète 200 |
| 20 | Périmètre logistique | Hors périmètre 403 à la collecte et à la distribution ; dans le périmètre 200 ; périmètre vide couvre tout le territoire |
| 21 | Statistiques | Périmètre structure / donateur / admin, comptes en attente visibles par l'admin seulement |
| 22 | Reçu PDF | 409 avant réception ; PDF après réception (donateur et admin) ; 403 pour structure et tiers ; 401 anonyme |
| 23 | Exports | 403 pour donateur, structure et logistique ; CSV avec BOM et en-tête ; synthèse CSV et PDF ; format inconnu 400 |

### 4.2 Fonctionnalités — `tests/features.test.ts` (7 tests, non exécutés)

| Scénario | Suite | Vérifie |
| --- | --- | --- |
| 24 | Carte publique | Référentiels (catégories, régions, priorités, actions), agrégats régionaux sans session |
| 25 | Filtre carte | Filtre par catégorie, catégorie inconnue ignorée (`category = null`) |
| 26 | Recommandations | Score 0–100, raisons, six suggestions maximum, demande locale avant demande lointaine, structure limitée à ses demandes |
| 27 | Notifications | Alerte admin à l'inscription d'une structure, cloisonnement donateur, validation notifiée, proposition, affectation, lecture d'une notification par son seul destinataire, tout marquer comme lu |
| 28 | Optimisation | 403 hors admin ; aperçu du plan ; application créant une affectation `en_attente_acceptation` avec note « optimisée » ; plan recalculé ; historique |
| 29 | Sécurité | Origine absente ou étrangère 403, type non JSON 415, champs inconnus et valeurs hors bornes 400, JSON malformé 400, charge SQL stockée littéralement |
| 30 | Concurrence | Deux affectations simultanées sur un don de 10 : une seule réussit (201), l'autre est refusée (400) ; quantités réservées et disponibles exactes |

### 4.3 Algorithmes — `tests/matching.test.ts` (20 tests, exécutés, réussis)

| Suite | Test |
| --- | --- |
| Proximité | la même région est à zéro kilomètre |
| Proximité | Casablanca est plus proche de Marrakech que de Dakhla |
| Proximité | une région inconnue retombe sur une distance pénalisante |
| Score 50 / 30 / 20 | une demande de la même région passe devant une demande lointaine |
| Score 50 / 30 / 20 | les composantes totalisent 100 points (100, 80, 55) |
| Score 50 / 30 / 20 | un besoin presque couvert est moins prioritaire qu'un besoin intact |
| Score 50 / 30 / 20 | une région inconnue ne donne aucun point de proximité |
| Score 50 / 30 / 20 | le score reste borné à 100 et les raisons sont explicites |
| Priorité | chaque niveau a son nombre de points (10 / 20 / 30 / 45) |
| Optimisation 35 / 20 / 45 | un don disponible est proposé sur une demande compatible |
| Optimisation 35 / 20 / 45 | les réservations en attente réduisent la capacité de la demande |
| Optimisation 35 / 20 / 45 | un don plus grand que le reste à couvrir est affecté partiellement |
| Optimisation 35 / 20 / 45 | une demande sans capacité écarte le don avec un motif |
| Optimisation 35 / 20 / 45 | les catégories différentes ne sont jamais rapprochées |
| Optimisation 35 / 20 / 45 | un don sans quantité disponible ou retiré/refusé n'entre pas dans le plan |
| Optimisation 35 / 20 / 45 | une demande clôturée est ignorée |
| Optimisation 35 / 20 / 45 | un don peut être réparti entre plusieurs demandes |
| Optimisation 35 / 20 / 45 | le plan ne dépasse jamais la capacité d'une demande |
| Optimisation 35 / 20 / 45 | la demande urgente est servie avant une demande de priorité basse |
| Optimisation 35 / 20 / 45 | la demande souhaitée par le donateur départage deux demandes équivalentes |

### 4.4 Règles d'affichage — `tests/rules.test.ts` (6 tests, exécutés, réussis)

| Test | Vérifie |
| --- | --- |
| la progression est un pourcentage borné | 0 ≤ progression ≤ 100 |
| le reste à couvrir et la quantité disponible ne deviennent jamais négatifs | `needRemaining`, `needAvailable`, `needToReceive` |
| sans affectation, le don est proposé ou retiré | statut `propose` / `retire` |
| une affectation en attente laisse le don en attente d'acceptation | statut `en_attente_acceptation` |
| chaque étape se reflète sans masquer les affectations partielles | `accepte`, `en_cours_collecte`, `distribue`, `reception_partielle`, `receptionne` |
| un don réparti reste partiel tant que toutes les affectations ne sont pas reçues | don réparti, refus et réception partielle |

## 5. Couverture des exigences

| Exigence | Tests |
| --- | --- |
| Comptes, rôles, validation, attribution de rôle | Scénarios 1 à 5 |
| Besoins, priorité, propriété, statuts calculés | Scénarios 6 à 9 |
| Proposition, retrait, affectation, décision, annulation | Scénarios 10 à 16 |
| Collecte, distribution, réception unique, périmètre | Scénarios 17 à 20 |
| Statistiques, reçus, exports | Scénarios 21 à 23 |
| Carte, recommandations, notifications, optimisation | Scénarios 24 à 28 |
| Sécurité et concurrence | Scénarios 29 et 30 |
| Algorithmes (distance, scores, plan) | 20 tests `matching.test.ts` |
| Statut calculé et quantités affichées | 6 tests `rules.test.ts` |

## 6. Vérifications effectuées et limites

| Vérification | Résultat |
| --- | --- |
| Typecheck strict (`npm run typecheck`) | 0 erreur, après correction d'une accolade JSX manquante dans `profile.tsx` et du type `nullableNumber` dans `db.ts` |
| Build client (`npm run build`) | réussi, `main.js` 928 Ko, `main.css` 61,4 Ko |
| Tests unitaires sans base | 26 / 26 réussis |
| Suite complète (`npm test`) | échoue faute de PostgreSQL (`ECONNREFUSED 127.0.0.1:5432`) |
| Vérification visuelle des interfaces après refonte | non effectuée |
| Captures d'écran du rapport | non refaites ; elles montrent le jeu de démonstration précédent |
| Diagrammes UML | sources et PNG régénérés ; figure du cycle de vie de l'affectation ajoutée |
| Rapport PFA | compilé (43 pages), figures vérifiées |

## 7. Défauts trouvés et corrigés pendant la relecture

| Défaut | Cause | Correction |
| --- | --- | --- |
| `profile.tsx` refusé par TypeScript | accolade JSX manquante après le bloc conditionnel du périmètre | accolade rétablie ; typecheck à 0 erreur |
| Erreur de type dans `db.ts` | `nullableNumber` n'acceptait que `Date` ou `string` alors que les dates des affectations sont des nombres | signature élargie à `number \| Date \| string \| null` |
| Test d'algorithme en échec | l'attendu de motif ne correspondait pas au message réel (« Aucune demande ouverte de la même catégorie ») | assertion alignée sur le message |

## 8. Conclusion

La suite compte 56 cas alignés sur le nouveau modèle : 30 tests d'API et de fonctionnalités,
20 tests d'algorithmes et 6 tests de règles. Les tests unitaires (26 cas) passent ; les tests
d'API et de fonctionnalités restent à exécuter avec `npm test` sur un poste où PostgreSQL 16
est démarré. Le typecheck et le build du client passent. Les interfaces et les captures
n'ont pas été revérifiées après la refonte.
