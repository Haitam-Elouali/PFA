# Rapport de tests

## 1. Synthèse

| Suite | Fichier | Cas | Exécutés | Réussis | Échecs |
| --- | --- | --- | --- | --- | --- |
| API et règles métier | `tests/api.test.ts` | 30 | 30 | 30 | 0 |
| Fonctionnalités complémentaires | `tests/features.test.ts` | 7 | 7 | 7 | 0 |
| Algorithmes | `tests/matching.test.ts` | 21 | 21 | 21 | 0 |
| Règles et statut global | `tests/rules.test.ts` | 7 | 7 | 7 | 0 |
| **Total** | | **65** | **65** | **65** | **0** |

Exécution du 30 décembre 2026 sur Node.js 22.24.0 avec PostgreSQL 16.10 local
(`postgres://postgres:postgres@127.0.0.1:5432/postgres`), commande `npm test`. Le fichier
`tests/setup.ts` recrée la base jetable `madrassa_test` avant chaque exécution ; aucune base de
développement n'est touchée. Les nombres ci-dessus sont les compteurs réels de `node:test`.

Vérifications associées :

| Vérification | Résultat |
| --- | --- |
| `npm run typecheck` | 0 erreur |
| `npm run build` | réussi (client Vite 6) |
| `npm test` | 65 / 65 réussis |

## 2. Scénarios d'API et de fonctionnalités

| N° | Domaine | Ce qui est vérifié |
| --- | --- | --- |
| 1 | Lecture publique | Visiteur : `/api/needs`, `/api/map`, `/api/referentials` en 200 ; toutes les routes privées en 401 |
| 2 | Inscription | Donateur actif ; structure créée `en_attente` et bloquée à la publication (403) |
| 3 | Validation | Seul l'administrateur valide une structure, qui peut ensuite publier |
| 4 | Inscription et session | E-mail invalide, mot de passe court refusés ; doublon 409 ; mauvais mot de passe 401 ; déconnexion révoque la session |
| 5 | Rôles | Attribution d'un rôle métier et d'un périmètre ; région inconnue refusée ; soi-même 400 ; cible admin 403 ; promotion en structure remise en attente ; rôle `admin` refusé (400) |
| 6 | Besoins | Publication priorisée ; filtres région, catégorie, priorité et recherche ; priorité invalide 400 ; donateur interdit (403) |
| 7 | Propriété d'un besoin | Autre structure 403 ; administrateur 403 ; propriétaire modifie |
| 8 | Quantités d'un besoin | Impossible de réduire sous les engagements et réservations (400) ; `satisfaite` non manuelle (400) |
| 9 | Satisfaction calculée | Couverture par acceptation → `satisfaite` ; élargissement → `ouverte` ; clôture et réouverture |
| 10 | Proposition de don | Statut `propose`, besoin souhaité non affectant, aucune réservation ; don sans besoin souhaité accepté |
| 11 | Contrôles de proposition | Rôle 403 ; besoin clôturé 400 ; besoin inconnu 404 ; quantité 0 ou catégorie invalide 400 |
| 12 | Affectation admin | Création refusée aux autres rôles ; statut `en_attente_acceptation` ; quantités réservées et non engagées |
| 13 | Plafonds d'affectation | Catégorie, besoin clôturé, plafonds du don et du besoin, quantité nulle, identifiants inconnus |
| 14 | Acceptation partielle | Décision réservée à la structure propriétaire ; quantité > proposée 400 ; reliquat libéré ; deuxième décision 409 |
| 15 | Refus et annulation | Refus libère les unités, statut global `refuse`, décision unique ; annulation admin seulement ; quantités réaffectables |
| 16 | Retrait | Rôle contrôlé ; retrait dans la limite du disponible ; retrait total → `retire` ; quantités réservées non retirables |
| 17 | Cycle complet | Proposition → affectation → acceptation → collecte → distribution → réception ; historique ordonné des six opérations |
| 18 | Séquence et rôles | Collecte/distribution/réception impossibles hors séquence (409) ou par un autre rôle (403) ; étapes non rejouables |
| 19 | Réception | Réception réservée à la structure propriétaire ; borne 0..acceptée ; partielle exige une note ; réception unique (409) ; complète → `receptionne` |
| 20 | Périmètre logistique | Hors périmètre 403 à la collecte et à la distribution ; dans le périmètre 200 ; région du besoin respectée |
| 21 | Statistiques | Chaque rôle ne voit que son périmètre ; structure limitée à ses besoins ; administrateur voit les comptes en attente |
| 22 | Reçu PDF | 409 avant réception ; PDF valide pour le donateur propriétaire et l'administrateur ; 403 pour les autres ; 401 sans session |
| 23 | Exports | CSV/PDF globaux réservés à l'administrateur ; BOM UTF-8 ; format inconnu 400 |
| 24 | Carte | API publique, agrégats par région, catégories et priorités exposées |
| 25 | Filtre carte | Filtre catégorie respecté ; catégorie inconnue ignorée |
| 26 | Recommandations | Score 0..100, raisons présentes, préférence locale ; structure limitée à ses besoins |
| 27 | Notifications | Structure, validation, proposition, affectation notifient les bonnes parties ; lecture privée ; marquage lu |
| 28 | Optimisation | Plan réservé à l'administrateur ; propositions justifiées ; application crée des affectations en attente ; journalisation |
| 29 | Sécurité | Origine cross-origin 403, origine absente 403, `text/plain` 415, champ inconnu 400, catégorie invalide, quantité négative, JSON invalide, injection SQL neutralisée |
| 30 | Concurrence | Deux affectations simultanées sur 10 unités : statuts `[201, 400]`, réservé 10, disponible 0 |
| 31 | Réaffectation après refus | Don de 100, affectation de 60 refusée : disponible 100, statut `refuse`, optimiseur propose le don, réaffectation totale en 201 |
| 32 | Reliquat après acceptation partielle | Acceptation de 50 sur 80 : disponible 50, statut `accepte`, réaffectation de 50 |
| 33 | Affectations multiples | Deux affectations sur le même don, plafond respecté, annulation libère les unités, troisième affectation acceptée |
| 34 | Réception partielle du don | 60 reçus sur 100 avec 40 disponibles : statut `reception_partielle` ; après réception des 40 restants : `receptionne` |
| 35 | Refus et acceptation simultanés | 60 refusés et 40 acceptés : engagé 40, disponible 60, statut `accepte` |
| 36 | Périmètre vide | Aucune affectation, aucun besoin, aucun don, aucun historique, statistiques vides ; collecte/distribution 403 ; accès par identifiant refusé ; périmètre régional limité ; `national` explicite autorisé |
| 37 | Journal append-only | `UPDATE` et `DELETE` refusés par le trigger ; suppression d'un don ou d'un acteur référencé refusée ; historique inchangé |

## 3. Tests d'algorithmes (`matching.test.ts`, 21 cas)

- Distance : même région 0 km ; Casablanca plus proche de Marrakech que de Dakhla ; région
  inconnue 1 500 km.
- Recommandation 50 / 30 / 20 : même région prioritaire ; score parfait 100 ; composantes
  totalisent 100 ; demande presque couverte moins prioritaire ; région inconnue = 50 ; score
  borné et raisons explicites.
- Priorité : 10 / 20 / 30 / 45.
- Optimisation 35 / 20 / 45 : proposition sur demande compatible ; réservations déduites ;
  affectation partielle ; demande sans capacité avec motif ; catégories différentes ;
  don sans disponible ou retiré exclu ; **don refusé avec unités libres inclus** ; demande
  clôturée ignorée ; don réparti entre plusieurs demandes ; capacité jamais dépassée ;
  urgente servie avant basse ; besoin souhaité en départage.

## 4. Tests de règles (`rules.test.ts`, 7 cas)

- Progression bornée 0..100 ; reste à couvrir et capacité jamais négatifs.
- Statut global : proposé/retiré sans affectation ; en attente ; accepté, en collecte,
  distribué, réception partielle, réceptionné ; don réparti ; refus seul → `refuse` ;
  refus + acceptation → `accepte` ; réception partielle avec unités libres →
  `reception_partielle` ; réception complète + reste retiré → `receptionne`.

## 5. Couverture des exigences

| Exigence | Tests |
| --- | --- |
| Comptes, rôles, validation, attribution de rôle, périmètre | Scénarios 1 à 5 et 36 |
| Besoins, priorité, propriété, quantités, statuts calculés | Scénarios 6 à 9 |
| Proposition, retrait, affectation, décision, annulation, réaffectation | Scénarios 10 à 16 et 31 à 35 |
| Collecte, distribution, réception unique, périmètre | Scénarios 17 à 20 et 36 |
| Statistiques, reçus, exports | Scénarios 21 à 23 |
| Carte, recommandations, notifications, optimisation | Scénarios 24 à 28 |
| Sécurité, concurrence, journal append-only | Scénarios 29, 30 et 37 |
| Algorithmes (distance, scores, plan) | 21 tests `matching.test.ts` |
| Statut global et quantités affichées | 7 tests `rules.test.ts` |

## 6. Défauts trouvés et corrigés pendant l'audit

| Défaut | Cause | Correction |
| --- | --- | --- |
| Un don refusé n'était plus proposé par l'optimiseur | `buildAllocationPlan` excluait le statut global `refuse` | éligibilité fondée sur `availableQuantity > 0` hors `retire` ; test dédié |
| Statut global `receptionne` trompeur | il ne regardait pas la quantité disponible | `receptionne` exige aucune unité disponible ni réservée ; sinon `reception_partielle` |
| Un refus rendait le don `refuse` sans distinguer le réaffectable | calcul par simple présence d'affectations | statut `refuse` réservé au cas sans affectation active avec unités libres ; un seul refus ne bloque plus le don |
| Périmètre logistique vide = accès national | `perimetreRegions` vide interprété comme « tout » | vide = aucun accès (`1 = 0`), valeur explicite `national` pour tout le territoire |
| Session sans périmètre | `currentUser` ne sélectionnait pas `users.perimetre` | colonne ajoutée à la requête de session ; test de collecte réparé |
| Liste `/api/needs` non cloisonnée pour la logistique | aucun filtre de périmètre dans la route | filtre logistique ajouté |
| Journal effaçable en cascade | `operations` en `ON DELETE CASCADE` | clés `RESTRICT` + trigger `operations_append_only` ; test scénario 37 |
| `Donateur.typeStructure` incohérent | attribut recopié du modèle précédent | retiré de la classe `Donateur`, porté par `StructureBeneficiaire` |
| Doublon de cas d'utilisation | « Affecter un don » présent dans UC03 et UC04 | retiré de UC04 ; UC04 porte optimisation, prévisualisation/application, collecte, distribution et réception |
| Filtre priorité absent de l'interface des besoins | barre de filtres incomplète | sélecteur Basse / Normale / Haute / Urgente envoyant `priority` à l'API |
| `nullableNumber` refusait les dates numériques | signature trop étroite | signature élargie |
| Accolade JSX manquante dans `profile.tsx` | refonte du bloc périmètre | accolade rétablie |

## 7. Limites

- Les tests appellent l'API Hono en mémoire, sans navigateur : les interactions visuelles ne
  sont pas couvertes par la suite automatique.
- La concurrence est testée par deux requêtes simultanées (`Promise.all`) sur la même base ;
  elle ne remplace pas un test de charge.
- La carte dépend d'OpenStreetMap pour le fond de tuiles ; les agrégats sont testés côté API.
- Les tests d'API s'exécutent sur une base PostgreSQL réelle recréée à chaque lancement ; sans
  serveur PostgreSQL démarré, `npm test` échoue à la connexion (`ECONNREFUSED 127.0.0.1:5432`).
