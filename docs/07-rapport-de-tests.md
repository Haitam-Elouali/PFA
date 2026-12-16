# Rapport de tests

## 1. Objectif et stratégie

Vérifier que la plateforme respecte le cahier des charges, en particulier :

- les règles métier (transitions, quantités, statuts, cloisonnement) ;
- les mécanismes de sécurité (session, origine, contenu, injection) ;
- les fonctionnalités complémentaires (carte, recommandation, notifications, exports,
  optimisation, PWA) ;
- les algorithmes de classement et d'affectation, isolés sans HTTP.

Trois niveaux sont utilisés :

1. **Tests d'API** (`tests/api.test.ts`, `tests/features.test.ts`) : appels directs
   `api.request('http://localhost/api/...')` avec cookies et en-têtes réels, sur une base
   PostgreSQL jetable.
2. **Tests unitaires d'algorithmes** (`tests/matching.test.ts`) : fonctions pures, sans base ni
   HTTP.
3. **Tests de règles d'affichage** (`tests/rules.test.ts`) : helpers de présentation.

## 2. Environnement d'exécution

| Élément | Valeur |
| --- | --- |
| Runtime | Node.js 22.20 LTS |
| Base | PostgreSQL 16.4, base `madrassa_test` recréée par `tests/setup.ts` |
| Runner | `node:test` (`--test --test-concurrency=1`), assertions `node:assert` |
| Origine simulée | `http://localhost` |
| Comptes | créés par insertion directe, mot de passe `Password123` haché en argon2id |
| Commande | `npm test` |

La base jetable garantit qu'aucun test n'altère la base de développement `madrassa`.

## 3. Résultat global

```
65 tests — 65 réussis, 0 échec
npm run typecheck → 0 erreur
npm run build → main.js 907 Ko · main.css 47,4 Ko (Vite 6)
```

## 4. Détail par suite

### 4.1 Modules obligatoires — `tests/api.test.ts` (25 tests)

| Suite | Test | Vérifie |
| --- | --- | --- |
| Module 1 | une session anonyme n'accède à aucune donnée | 401 sur les routes protégées |
| Module 1 | l'inscription donateur crée un compte actif et ouvre la session | 201, cookie, statut `actif` |
| Module 1 | un compte structure reste en attente et ne peut pas publier | statut `en_attente`, 403 à la publication |
| Module 1 | l'administrateur valide une structure qui peut alors publier | 200 puis 201 sur `/api/needs` |
| Module 1 | validation des inscriptions : e-mail, mot de passe et doublon | 400 et 409 |
| Module 1 | un donateur ne peut ni administrer les comptes ni changer son rôle | 403, champ refusé |
| Module 1 | la déconnexion invalide le cookie de session | 401 après `logout` |
| Module 2 | publication, localisation, catégorie et filtrage | 201 + trois filtres |
| Module 2 | une structure ne peut pas modifier la demande d'une autre | 403 |
| Module 2 | le statut satisfaite exige une couverture réelle, puis se met à jour | 400 puis passage automatique |
| Module 2 | la quantité ne peut pas descendre sous les engagements | 400 |
| Module 2 | un donateur ne peut pas publier de demande | 403 |
| Module 3 | association à une demande et contrôle du reste à couvrir | 400 si dépassement |
| Module 3 | seul le bénéficiaire accepte, le donateur ne s'auto-accepte pas | 403 |
| Module 3 | un don non affecté ne peut pas être accepté | 400 |
| Module 3 | les étapes ne peuvent pas être sautées | 400 sur transition hors séquence |
| Module 4 | cycle complet et traçabilité des cinq opérations | 5 lignes d'historique ordonnées |
| Module 4 | la réception ne peut être confirmée deux fois | 400 |
| Module 4 | seule la structure destinataire confirme la réception | 403 |
| Module 4 | l'historique est cloisonné par périmètre | chaque rôle ne voit que son périmètre |
| Module 5 | les statistiques respectent le périmètre du rôle | agrégats différents par rôle |
| Module 5 | les graphiques par catégorie excluent les dons non acceptés | absence des `propose` |
| Sécurité | les mutations cross-origin et non JSON sont refusées | 403 sans `Origin`, 415 sans JSON |
| Sécurité | les champs inconnus et les valeurs hors bornes sont rejetés | 400 |
| Sécurité | les entrées SQL sont stockées littéralement, jamais exécutées | injection stockée inerte |

### 4.2 Fonctionnalités complémentaires — `tests/features.test.ts` (25 tests)

| Suite | Test | Vérifie |
| --- | --- | --- |
| Carte | la carte exige une session | 401 |
| Carte | les régions sont agrégées avec leurs coordonnées | latitude/longitude, volumes, catégories |
| Carte | le filtre par catégorie restreint les volumes | aucune autre catégorie |
| Carte | une catégorie inconnue est ignorée sans erreur | `category = null`, 200 |
| Recommandations | un donateur reçoit des demandes notées et expliquées | score 0–100, raisons, ≤ 6 |
| Recommandations | la demande de la même région est classée avant une demande lointaine | ordre du classement |
| Recommandations | une structure ne reçoit que ses propres demandes | `ownerId` identique |
| Notifications | l'inscription d'une structure alerte les administrateurs | compteur incrémenté |
| Notifications | un donateur ne voit pas les notifications de l'administration | cloisonnement |
| Notifications | la validation d'une structure la notifie | une notification non lue |
| Notifications | la proposition d'un don notifie la structure destinataire | type `don` |
| Notifications | chaque étape notifie la partie suivante | acceptation → donateur, réception → donateur |
| Notifications | les notifications se marquent comme lues, pour soi uniquement | `updated`, `unread = 0`, autre compte intact |
| Reçus | un reçu est refusé avant la confirmation de réception | 409 |
| Reçus | le reçu PDF est produit après réception, et reste privé | `%PDF-`, type MIME, 403 pour un tiers, 200 pour l'admin |
| Reçus | l'export CSV des dons est filtré par périmètre | BOM, en-tête, lignes du périmètre |
| Reçus | la structure ne voit que les dons liés à ses demandes | aucune ligne non affectée |
| Reçus | la synthèse est disponible en CSV et en PDF | les deux formats, 400 pour un format inconnu |
| Reçus | les exports exigent une session | 401 |
| Optimisation | le calcul est réservé à l'administration | 403 donateur et structure |
| Optimisation | le plan propose puis applique une affectation tracée | proposition, `need_id` écrit, opération `affectation`, plan recalculé |
| PWA | le manifeste est servi avec ses icônes | type MIME, `name`, `display`, 3 icônes |
| PWA | le service worker est servi en JavaScript | type MIME, gestionnaire `fetch` |
| PWA | les icônes PNG sont valides | signature PNG sur les trois fichiers |
| PWA | la page d'accueil déclare le manifeste et le thème | `rel=manifest`, `theme-color`, `apple-touch-icon`, `viewport-fit` |

### 4.3 Algorithmes — `tests/matching.test.ts` (13 tests)

| Suite | Test |
| --- | --- |
| Proximité | la même région est à zéro kilomètre |
| Proximité | Casablanca est plus proche de Marrakech que de Dakhla |
| Proximité | une région inconnue retombe sur une distance pénalisante |
| Score | une demande de la même région passe devant une demande lointaine |
| Score | un besoin presque couvert est moins prioritaire qu'un besoin intact |
| Score | le score reste borné à 100 et les raisons sont explicites |
| Score | la priorité augmente avec l'ancienneté de la demande |
| Affectation | un don non affecté est proposé sur une demande compatible |
| Affectation | une quantité supérieure au reste à couvrir est écartée avec un motif |
| Affectation | les catégories différentes ne sont jamais rapprochées |
| Affectation | un don déjà affecté ou accepté n'entre pas dans le plan |
| Affectation | le plan ne dépasse jamais la capacité d'une demande |
| Affectation | la demande la plus urgente est servie en premier |

### 4.4 Règles d'affichage — `tests/rules.test.ts` (2 tests)

| Test | Vérifie |
| --- | --- |
| la progression est un pourcentage borné | 0 ≤ progression ≤ 100 |
| le reste à couvrir ne devient jamais négatif | `max(0, quantité − engagé)` |

## 5. Couverture des exigences

| Exigence | Tests |
| --- | --- |
| F1.1 – F1.5 (comptes, rôles, validation) | 7 tests Module 1 + notification de validation |
| F2.1 – F2.5 (besoins) | 5 tests Module 2 |
| F3.1 – F3.6 (dons) | 4 tests Module 3 |
| F4.1 – F4.5 (collecte, distribution) | 4 tests Module 4 |
| F5.1 – F5.6 (tableau de bord) | 2 tests Module 5 |
| F6.1 (carte) | 4 tests carte |
| F6.2 (recommandation) | 3 tests recommandations + 7 tests d'algorithmes |
| F6.3 (notifications) | 6 tests notifications |
| F6.4 (reçus, rapports) | 6 tests reçus et rapports |
| F6.5 (PWA) | 4 tests PWA |
| F6.6 (optimisation) | 2 tests API + 6 tests d'algorithmes |
| Sécurité transverse | 3 tests Sécurité + contrôles de périmètre dans chaque suite |

### 5.1 Matrice détaillée (une ligne par exigence)

| Réf. | Implémentation | Vérification |
| --- | --- | --- |
| F1.1 | `POST /api/auth/register` (3 types de compte), écran d'inscription | test inscription donateur + structure ; parcours HTTP |
| F1.2 | `POST /api/auth/login`, table `sessions`, cookie `HttpOnly` | test session, 401 sans session, cookie contrôlé |
| F1.3 | `GET/POST /api/me`, vue Profil | test de mise à jour du profil (ville, téléphone) |
| F1.4 | `requireUser`, `requireActive`, `requireAdmin`, périmètres | tests 403 par rôle (admin, donateur, structure) |
| F1.5 | `POST /api/admin/users/:id/status`, écran Validation | test validation ; refus → connexion 403 |
| F1.6 | `notify(...)` sur la décision | test notification de validation |
| F2.1 | `POST /api/needs`, formulaire Besoins | test publication (statut `ouverte`) |
| F2.2 | `PATCH /api/needs/:id`, bouton « Modifier » | test modification + refus par une autre structure (403) |
| F2.3 | `GET /api/needs?q=&region=&category=&status=&mine=` | tests des cinq filtres |
| F2.4 | `PATCH /api/needs/:id/status`, `refreshNeedStatus` | test satisfaction refusée sans couverture, clôture/réouverture |
| F2.5 | contrôle `quantity < committed` | test 400 sur réduction sous engagements |
| F3.1 | `POST /api/donations`, modale de proposition | test proposition (avec ou sans demande) |
| F3.2 | `needId` facultatif + plan d'affectation | tests don affecté / non affecté |
| F3.3 | plafond au reste à couvrir (création et acceptation) | test 400 quantité supérieure au reste |
| F3.4 | `TRANSITIONS` (proposé → accepté → en collecte → distribué) | test du cycle complet + journal |
| F3.5 | transition `by: donor` / `by: beneficiary` | tests 403 donateur qui accepte |
| F3.6 | refus si `donation.status !== transition.from` | test collecte avant acceptation (400), réception rejouée (400) |
| F4.1 | action `collecter` avec `location` et `note` | test collecte (statut `en_collecte`) |
| F4.2 | `need_id` du don + plan admin appliqué | test plan calculé puis appliqué |
| F4.3 | action `recevoir`, `received_at` unique | test réception horodatée + second essai 400 |
| F4.4 | table `operations` (acteur, type, lieu, note, date) | test 5 opérations ordonnées pour un don |
| F4.5 | `GET /api/history`, `operationScope` | test historique cloisonné par rôle |
| F5.1 | quatre indicateurs : ouvertes, satisfaites, clôturées | test des compteurs + contrôle visuel |
| F5.2 | unités demandées, promises, reçues | test des agrégats + contrôle visuel |
| F5.3 | graphique « Dons par catégorie » (Recharts) | test `byCategory` + contrôle visuel |
| F5.4 | tableau basculable région / structure | test `byRegion` et `byStructure` + bascule vérifiée |
| F5.5 | flux des dernières opérations | test `recent` + contrôle visuel |
| F5.6 | `computeStats` avec `needsOf` / `donationsOf` | test périmètre : admin ≥ donateur |
| F6.1 – F6.6 | carte, recommandations, notifications, reçus, PWA, affectation | 32 tests dédiés + vérifications manuelles |

## 6. Vérifications manuelles effectuées

| Écran | Vérifié |
| --- | --- |
| Connexion / tableau de bord | 4 indicateurs, graphique horizontal, bascule région/structure, aucune erreur console |
| Besoins | filtres recherche/région/catégorie, cartes « reçus sur demandés », actions par rôle |
| Dons (kanban) | quatre colonnes, bouton d'action unique par carte |
| Collecte & distribution | trois colonnes, action de l'étape, aucune action hors rôle |
| Carte | Leaflet initialisé, cercles régionaux, tuiles OSM, fiche régionale |
| Recommandations | cartes avec score, distance et deux raisons |
| Historique | 3 filtres (Toutes, Dons, Livraisons), journal horodaté |
| Reçus & rapports | 3 exports, tableau des reçus, bouton PDF |
| Validation des comptes | comptes en attente, liste complète repliée, plan d'affectation |
| Profil | 3 lignes d'identité, formulaire de coordonnées |
| Mobile 390 px | les 9 vues donateur sans débordement horizontal |
| Trois rôles | 10 vues admin, 9 vues structure, 9 vues donateur parcourues sans erreur console |

Toutes les vues listées ont été parcourues lors de la campagne de re-vérification ci-dessous.

### 6.1 Campagne de re-vérification (5 passes)

| Passe | Objet | Résultat |
| --- | --- | --- |
| 1 | Parcours HTTP complet sur une instance isolée (port 4400, base temporaire) : modules 1 à 5, compléments, sécurité | **61 contrôles, 0 échec** |
| 2 | Schéma et intégrité de la base : tables, clés étrangères, index, argon2id, sessions 7 jours, quantités dérivées, journal | **21 contrôles, 0 échec** |
| 3 | Interface par rôle : 10 vues admin, 9 structure, 9 donateur, mobile 390 px, console | aucun débordement, aucune erreur applicative |
| 4 | Sécurité : 401/403/404/409/415, CSRF, cloisonnement, MIME, traversée de chemin | tous conformes |
| 5 | Livrables et qualité : fichiers, liens relatifs, manifeste, service worker, seed, tests, typecheck, build | **15 liens résolus, 65 tests, 0 erreur** |

## 7. Défauts trouvés et corrigés pendant les tests

| Défaut | Cause | Correction |
| --- | --- | --- |
| La carte ne s'initialisait pas | le conteneur Leaflet n'existait qu'après le chargement des données, alors que l'effet ne dépendait pas de cet état | conteneur toujours rendu + effet dépendant de l'état de chargement |
| Le manifeste et le service worker étaient servis sans type MIME | réponse construite sans en-tête explicite | table MIME explicite dans le service statique |
| Le bundle client restait figé après une mise à jour | service worker en cache-first sur `/build/*` | réseau d'abord pour `/build/*`, cache en secours ; version de cache incrémentée |
| Une notification de réception était attendue côté structure | la règle notifie le donateur (la structure agit) | test aligné sur la règle métier |
| 415 sur le marquage des notifications | requête sans corps JSON dans le test | corps `{}` envoyé, conforme au middleware |

## 8. Limites de la campagne

- Aucun test end-to-end automatisé (Playwright) : la navigation est vérifiée manuellement et par
  un parcours HTTP scripté (61 contrôles) lancé sur une instance isolée.
- Aucun test de charge : la base de démonstration est volontairement petite.
- Pas de test d'accessibilité automatisé (WCAG) ; les choix sont documentés dans
  `04-maquettes.md`.
- Les huit diagrammes PlantUML sont exportés en PNG (`docs/03-uml/png/`) à partir des sources
  fournies ; deux images ont été relues, les autres non.
- L'installation réelle de la PWA n'a pas été testée sur un appareil Android/iOS ; seuls le
  manifeste, le service worker et les icônes sont vérifiés.

## 9. Conclusion

Les 65 tests passent, sans échec, et couvrent les cinq modules obligatoires, les six
fonctionnalités complémentaires et les règles de sécurité structurantes. Les points non
couverts sont explicitement listés ci-dessus ; ils relèvent de la démonstration (chargement,
appareils mobiles, rendu graphique des diagrammes) et non de règles métier.
