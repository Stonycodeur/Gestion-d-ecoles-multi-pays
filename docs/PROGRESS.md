# Avancement

## Phase 0 : TERMINÉE (CI verte, run 44297072699 : shared+SQL, API+web, Flutter analyze/test/APK debug)
**Fait et vérifié ici**
- Moteur de notation + OAA (`packages/shared`) : 11 tests `node:test` verts (exemple 80/70/75/60 → 73 ; 14,6/20, 7,3/10, 73/100, B ; seuils ; couleurs ; arrondis ; moyennes à coefficients sur échelles mixtes ; anciennes notes conservées).
- SQL core (`infra/sql`) validé sur PostgreSQL 16 : `protect_root_admin` (UPDATE/DELETE refusés), un seul root, rôles root protégés, audit en ajout seul (UPDATE/DELETE/TRUNCATE refusés), RLS multi-tenant (isolation, absence de tenant, bypass root), seed Gabon + Côte d'Ivoire + pays à lettres. `bash infra/sql/run_tests.sh` → « SQL TESTS OK ».
- `docker compose config` valide.

**Vérifié par la CI GitHub (run 44296611421)** : `shared-and-sql` ✓, `api-web` ✓ (build + test NestJS, build Next.js). Mobile : `flutter pub get`, `gen-l10n` OK ; `flutter analyze` ne signalait que 5 avertissements `info` de dépréciation (le Flutter stable actuel déplace `material.dart` vers `package:material_ui`) ; la CI utilise `--no-fatal-infos`. **À migrer vers `material_ui` en Phase 1.**

**Non vérifiable localement** (réseau npm coupé, pas de Flutter) : (réseau npm coupé, pas de Flutter) : squelettes `apps/api` (NestJS), `apps/web` (Next.js), `apps/mobile` (Flutter), workflow CI. La CI GitHub les compilera au premier push ; tout échec sera corrigé en priorité.

**Livré** : `ARCHITECTURE.md` (avec ERD du noyau), `PERMISSIONS.md`, `README.md`, `CONTRIBUTING.md`, `DECISIONS.md`.

## Phase 1 (Core) : TERMINÉE (CI verte, run 44300037668)
**Fait et vérifié** : 19 tests shared (semver, registre de modules avec compat core et hooks isolés, TenantResolver, RBAC+ABAC dont GPS avec consentement et bypass root audité) + 3 tests module-oaa ; e2e NestJS (token obligatoire, sandbox ne produit jamais de root, module-oaa découvert dans `packages/modules` et activé par tenant seulement par un admin, isolation entre tenants, token/sous-domaine cohérents) ; mobile : choix de l'établissement, connexion, stockage sécurisé, écrans selon `/modules/active` (3 tests unitaires + 1 widget).

**Reste / limites connues de la Phase 1**
- L'authentification réelle OIDC/PKCE avec Keycloak (côté API `AUTH_MODE=oidc`, vérification JWKS) est codée mais **non testée contre un vrai Keycloak** ; le mobile utilise pour l'instant la connexion sandbox. Le flux AppAuth/PKCE mobile, la biométrie et le certificate pinning restent à brancher (prévu avec le paiement/sécurité, Phase 5 et 7), de même que MFA et le journal des connexions (Keycloak + table `sessions`).
- L'activation des modules par tenant est en mémoire dans l'API (`MemoryEnablementStore`) ; la persistance dans `feature_flags` est à faire en Phase 2 avec la couche d'accès aux données par tenant.
- Les droits `ROLE_PERMISSIONS` couvrent le noyau ; ils seront complétés module par module.
- Migration `material_ui` toujours à faire.

## Phase 2 (Pédagogie) : socle livré, reste listé ci-dessous (CI verte, run 44404108439)
**Fait et vérifié** : gabarit de schéma par établissement (17 tables, RLS forcée, index uniques anti double réservation d'enseignant, de classe et de salle) testé sur PG16 et via e2e avec un rôle non-superuser ; 29 tests shared (génération d'EDT sous contraintes avec rapport des heures non placées, conflits, iCal, moyennes à coefficients, classement ex æquo, bulletin dans l'échelle active, absences et impact sur l'axe social) ; API : classes, matières, enseignants, salles, élèves (+ hook `onStudentCreated`), EDT (génération, glisser-déposer, validation par la direction seule, publication, iCal), évaluations (échelle du référentiel figée, pas respecté), notes, bulletin JSON/PDF FR/EN, archivage, absences/justifications/décision, cahier de textes (recherche plein texte, visa) ; e2e PostgreSQL (isolation entre établissements, changement d'échelle en cours d'année sans toucher aux anciennes notes) ; web : EDT avec glisser-déposer, notes, absences, cahier de textes, file hors ligne, FR/EN/AR (RTL), service worker ; mobile : port Dart du moteur de notation (mêmes cas de test), file hors ligne avec priorité enseignant et journal de conflits (4 tests), écrans cahier de textes et classes avec cache hors ligne.

**Reste à faire pour clore la Phase 2 (non fait, rien n'est reporté après la v1)**
- Gestion du personnel : contrats, charge horaire réelle (seul `max_weekly_hours` existe) ; CRUD complet des établissements et assistant de création côté API/web (aujourd'hui insertion SQL + `provision_tenant_schema`) ; configuration web des échelles de notation par l'administrateur.
- Élèves : inscription en ligne et facture à l'inscription (facture : Phase 5 ; formulaire public : Phase 6), statuts de transfert/diplôme via l'API.
- EDT : remplacement de professeur (table `substitutions` prête, pas d'endpoint), vues jour/mois, export PDF (iCal fait), notifications de changement (Phase 3), contraintes de salle par type.
- Notes : compétences, relevés de notes université (UE, ECTS, validation, mentions), fiche BEPC (Phase 6).
- Cahier de textes : documents joints (MinIO), accès inspecteurs limité dans le temps (table prête), devoirs interactifs QCM, charge de travail par classe, brouillon/validation optionnelle.
- Mobile : écrans EDT, notes/bulletins et absences ; branchement de la file hors ligne sur les écrans de saisie ; base locale chiffrée (Drift) au lieu du stockage sécurisé.
- Sécurité : les séances du cahier de textes et les EDT publiés sont lisibles par tout utilisateur authentifié du même établissement (pas de restriction à sa propre classe) ; à restreindre.
- **Le hook `onGradeSubmitted` n'alimente pas encore l'OAA** : le module reçoit des identifiants d'élèves alors qu'il attend les 4 axes ; l'erreur est isolée (résultat `ok:false`). Le calcul des axes depuis les notes, l'assiduité et la gamification est prévu en Phase 4.
- Activation des modules par établissement toujours en mémoire (persistance dans `feature_flags` à brancher).

## Phase 3 (Communication) : API, web et mobile livrés en branche `phase-3-communication`
**Fait** : règles de messagerie (tableau 6.9) testées en pur ; chiffrement AES-GCM ; notifications localisées FR/EN/AR ; remplacement de professeur et charge horaire (logique pure testée, voir `staff.ts`) ; API : annuaire, fils et messages (pièces jointes ≤ 5 Mo via adaptateur stockage local/S3), actualités par public, newsletter par e-mail, sondages (un vote par compte), événements, notifications (liste, lu), enregistrement d'appareils, casier numérique (rétention configurable, purge, ABAC), passerelle Socket.IO ; adaptateurs sandbox + réels : stockage (local/S3-MinIO), push (sandbox/FCM), SMS (sandbox/Twilio), e-mail (sandbox/SMTP) ; notifications branchées sur notes, absences et publication d'EDT ; e2e comms ; web : messages (temps réel), actualités, notifications ; mobile : messages (envoi, file hors ligne), actualités, notifications, enregistrement push en mode sandbox.

**Reste (non fait, à clore avant la fin de la v1)**
- Mobile : vrai jeton FCM/APNs (`firebase_messaging` + `google-services.json` fournis par le propriétaire) ; aujourd'hui jeton sandbox. Création de fil depuis le mobile, pièces jointes mobile.
- Endpoints de la Phase 2 non encore exposés : remplacement de professeur, contrats/charge horaire, accès inspecteurs, API établissements.
- Purge automatique quotidienne du casier : appel `POST /locker/purge` disponible, planification à brancher (cron/RabbitMQ).
- Envoi SMS/e-mail selon préférences par type d'événement (seul le push et l'in-app sont déclenchés automatiquement) ; newsletter déclenchée manuellement.
- Modération des messages par la direction (`messages:all` existe, pas d'écran).

## Phase 4 (OAA, IA prédictive, gamification) : branche `phase-4-oaa-gamification`
**Fait** : calcul OAA générique par profil de niveau (73/100 → 14,6/20, 7,3/10, B vérifiés), alimentation depuis notes par catégorie de matière, assiduité, quiz et jeux ; historique, alertes à 50 % et pénalités proposées à 40 % exprimées dans l'échelle locale ; confidentialité par rôle ; gamification (XP idempotents, niveaux, badges, quiz avec mélange par tentative, réponses jamais exposées, chrono serveur, drapeau trop rapide, modes QCM/escape game/quiz d'équipe/boss, défis, équipes, classements) ; modèle de risque explicable (SHAP linéaire exact), service Python reproductible avec jeu de démonstration et fiche modèle, mesure de biais (règle des 4/5), paiement exclu ; modules `module-oaa`, `module-gamification`, `module-ia-predictive` ; e2e API ; pages web OAA / jeux / risque ; écrans mobiles quiz, classement, risque, OAA ; job CI Python.
**Corrections après la CI (branche phase-4b-fixes)** : écran mobile OAA relié au menu (`GET /me/students`), formulaires web de création de quiz/défi/équipe et de configuration OAA, permission `games:challenge`.
**Limites connues** : code vérifié par la CI (pas compilé localement) ; chemin xgboost/shap non testé ; création de jeux et configuration OAA web uniquement (D-023) ; écart D-020 à valider.

## Phase 5 (paiement, GPS, consentements) : branche `phase-5-payment-gps`
**Fait**
- Logique pure testée (13 tests) : unités mineures et devises, remises, échéanciers à somme exacte, affectation aux échéances les plus anciennes, statut de facture, rappels aux jours exacts, signature de webhook (HMAC, anti-rejeu, hex strict), conciliation, statistiques de recouvrement ; fenêtre de consentement GPS (fuseau, jours, plage passant minuit), haversine, filtre de précision, géofencing par transitions, purge, intervalle 30 s.
- Tables SQL (RLS) : plans de frais, factures, échéances, paiements, événements webhook, reçus ; consentements, zones, positions chiffrées, état, événements, journal d'accès.
- API : plans de frais, facture automatique à l'inscription (calculée par `module-payment`, enregistrée par le cœur), factures, paiement en ligne avec `Idempotency-Key`, webhook public signé idempotent, paiements manuels (espèces avec QR signé, chèque, virement), reçus PDF FR/EN, rappels (job quotidien appelable), conciliation, statistiques, annulation ; GPS : consentement révocable avec plage et durée, politique d'envoi pour l'app élève, réception des positions, alertes aux tuteurs consentants, carte/historique/événements, journal d'accès, zones, purge. Adaptateurs : sandbox pour tous les prestataires, Stripe, Airtel Money et Moov Money (réels, non testés faute de compte).
- Web : pages Paiements (famille et comptabilité) et GPS (consentement, carte, événements, zones, journal). Mobile : écrans paiement (hors achat intégré), consentement parent avec carte, envoi de position élève au premier plan et en arrière-plan (intervalle imposé par le serveur), script `tool/configure_native.py` (permissions Android/iOS, modes d'arrière-plan) exécuté en CI.
- Les écritures de paiement, de quiz et de GPS ne sont jamais mises en file hors connexion (web et mobile) : seules les consultations le sont.
**Limites connues / reste à faire**
- Adaptateurs Airtel/Moov/Stripe réels non testés en conditions réelles (identifiants requis) ; Moov au format générique.
- Les positions GPS ne sont pas poussées en temps réel par WebSocket (la page parent interroge toutes les 15 s) ; géofencing évalué à chaque position reçue.
- Reçus PDF : ouverture sur le web ; sur mobile la liste des paiements est affichée mais le PDF n'est pas encore ouvert (à traiter en phase 7).
- Les nouveaux écrans mobiles (Phase 4 et 5) utilisent des textes FR/EN en dur et pas encore les fichiers ARB ; RTL à vérifier : à traiter en phase 7.
- Entitlements iOS (push, localisation) et projet Xcode propre : phase 7 (préparation des stores).
- Surpaiement non crédité (D-029). Rappels : pas encore de tâche planifiée automatique (endpoint prêt).
- Pas de test automatisé de l'envoi de position en arrière-plan sur appareil réel (nécessite émulateur/appareil).

## Phase 6 (orientation, visiteur, ministères, API publique, marketplace…) : branche `phase-6-extensions`
**Lot 6a (CI verte)** : orientation et stages, fiche BEPC/CEP, ressources et forums, espace visiteur public (site, inscription en ligne, contact, statistiques) : API, web, mobile, tests e2e.
**Lot 6b (CI verte)** : marketplace de modules (soumission, revue automatique, décision racine, installation avec consentement, mises à jour, avis, retrait), connecteurs ministères (Gabon : MEN, MESR ; sandbox et HTTP), comptes d'inspecteurs, API publique (OAuth2 client credentials, REST, GraphQL, quotas, portail `/developers`), webhooks sortants signés avec relance, modules du registre correspondants ; web (Ministères, API, Marketplace, Développeurs) et mobile (Ministères, Marketplace). 75 tests e2e API, 80 tests shared.
**Limites connues**
- Quotas API en mémoire (un seul processus) ; le connecteur HTTP ministériel est générique (à aligner sur les API réelles) ; sandbox des modules tiers : pas d'isolation conteneur.
- Préparation des transmissions et administration des clients API / soumission de modules : web uniquement (administration lourde, documenté).
- Pas de tâche planifiée automatique pour `run-due` ni pour la relance des webhooks (endpoints prêts).
**Lot 6c (CI verte)** : assistant pédagogique génératif (résumés, QCM → brouillon de quiz, exercices, traduction, aide à la correction validée, tuteur filtré par âge) et VR/AR (`xr_assets`, rattachés aux leçons et ressources, visite publique 360°, visionneuse WebXR et mobile) ; web (/assistant, /xr, leçons, site public) et mobile (assistant, tuteur, visionneuse). Tests : 87 shared, e2e API 6c.
**Limites 6c**
- Sans `LLM_MODE=live` les réponses sont simulées et signalées comme telles ; la traduction simulée ne traduit pas (marqueur seulement).
- Les fichiers 3D/360° sont référencés par adresse : le téléversement vers MinIO n'est pas encore branché dans l'interface.
- AR mobile : dépend d'ARCore / AR Quick Look de l'appareil ; non vérifié sur appareil réel (aucun émulateur ici).
- L'assistant mobile n'enregistre pas les QCM en brouillon (web seulement).
**Phase 6 terminée** côté code ; fusion dans `main` après CI verte.

## Phase 7 (qualité, sécurité, exploitation, stores) : branche `phase-7-quality`
**Livré (CI verte sauf mention)**
- Sécurité HTTP (`applySecurity`) : en-têtes, CSP, CORS strict, limites de débit (général et /auth), taille de corps ; tests e2e.
- Suppression de compte dans l'application, demande d'effacement d'un enfant par le parent, effacement d'un élève par l'établissement (`students:erase`) ; pages légales FR/EN (modèles à compléter).
- Seed de démonstration Gabon (`npm run seed:demo`) : 4 établissements (primaire, collège, lycée, université), comptes pour chaque rôle, notes dans l'échelle locale, idempotent, refusé en production ; test e2e. Comptes sans mot de passe en mode sandbox ; `npm run seed:keycloak` les crée dans Keycloak avec le même identifiant.
- **Connexion réelle OIDC code + PKCE** (web et mobile/AppAuth), `GET /auth/config`, realm Keycloak importable (`infra/keycloak`, jetons 5 min, rotation du refresh, MFA possible), renouvellement silencieux, déconnexion unique.
- **Hors ligne corrigé** : 5xx/429/jeton expiré ne sont plus rangés à tort dans le journal des conflits (écriture conservée, ordre gardé) ; clés d'idempotence de bout en bout (table `idempotency_keys`, intercepteur global, files web et mobile) ; règles de synchronisation partagées et testées (priorité aux notes des enseignants, fusion des absences) ; données hors ligne isolées par utilisateur (poste partagé).
- Tâches planifiées (`SchedulerService`) : purge GPS, purge du casier, rappels de paiement, transmissions ministères dues, relance des webhooks ; verrou consultatif PostgreSQL (un seul réplica par cycle) ; test e2e.
- Exploitation : `/metrics` Prometheus protégé par jeton, alertes (p95 > 200 ms, 5xx, API arrêtée), tableau Grafana, Sentry sans corps ni en-têtes, Dockerfiles API/web, compose complet (API, web, seed, Keycloak avec import du realm), manifestes Kubernetes durcis (non-root, NetworkPolicy, HPA, PDB, limite au bord). Corrigés : tests SQL montés dans l'init Postgres, port du service IA.
- Préparation des stores : icône et splash, signature release depuis `key.properties`, entitlements iOS, Fastlane (piste interne Play, TestFlight), workflows `release-android` / `release-ios`, dossier `store/`, `docs/PUBLICATION_STORES.md`.
- Tests IA (qualité, biais/équité) déjà présents dans `apps/ai/tests`.
**Livré depuis (branche `phase-8-docs-finish`, CI verte)**
- Certificate pinning mobile (`pinned_client.dart`), stockage local chiffré (`encrypted_store.dart`, remplace Drift/SQLCipher : voir D-064), jeton FCM côté mobile, planificateur, métriques.
- API : configuration de l'échelle de notation par établissement, contrats et charge horaire, remplacements de professeur (notifications), `GET /timetable` pour tous les rôles + vue mensuelle + PDF, compétences (primaire), UE/ECTS et relevé PDF (supérieur), pièces jointes du cahier de textes (jusqu'à 5 Mo) et lien vers un QCM, cahier de textes filtré par classe, gestion des établissements par le Super-Admin racine.
- Mobile : écrans emploi du temps (remplacements), notes (consultation + saisie hors ligne prioritaire), absences (pointage/justification).
- Web : pages Administration (échelle, personnel, remplacements, établissements), Compétences/UE/pièces jointes, emploi du temps par rôle (semaine, mois, PDF, glisser-déposer).
- Guides utilisateur FR/EN, manuel d'administration, déploiement, script de charge `infra/loadtest/p95.mjs`.
**Livré en `phase-9-gaps` (CI verte)**
- Tests e2e web Playwright (5 scénarios : connexion, échelle de notation du lycée/primaire, emploi du temps) dans le job CI `web-e2e` (API sandbox + seed Gabon + build web de production).
- Mobile : pièces jointes (téléchargement avec jeton, aperçu des images) et lien vers le QCM dans le cahier de textes.
- Seed de démonstration : établissement et schéma créés dans une seule transaction.
**Livré en `phase-9b-keycloak`**
- Suppression de compte : désactivation de l'utilisateur Keycloak (adaptateur `IdentityAdapter`, sandbox/live, test unitaire avec faux serveur, e2e du chemin d'échec). Jamais essayé contre un vrai Keycloak.
**Livré en `phase-9c-mobile`**
- Notifications par SMS et e-mail (absences, rappels de paiement, factures, confirmations) en plus du push, avec interrupteurs par personne (`GET/PUT /me/notification-preferences`, web et mobile) ; adaptateurs sandbox/live existants (`SMS_MODE`, `EMAIL_MODE`).
- Mobile : enregistrement d'un QCM généré par l'assistant (classe + matière + validation de l'enseignant).
- Écart de lecture corrigé : la « modération des messages » citée dans les anciens restes à faire ne figure pas dans le cahier des charges ; elle n'est pas développée.
**Livré en `phase-9d-redis`**
- Limites de débit et quotas de l'API publique via Redis (`REDIS_URL`), repli local, test unitaire (faux client) et test contre un vrai Redis en CI. Le cache applicatif, RabbitMQ, Elasticsearch et TimescaleDB restent non branchés.
**Livré en `phase-9e-perf`**
- Le script de charge tourne en CI et fait échouer le job (budget 300 ms, réponses non 2xx = échec). Premier résultat : p95 de 4 à 22 ms sur 6 routes de lecture.
**Reste à faire (aucun report silencieux ; voir `RAPPORT_FINAL.md`)**
- Captures d'écran du README (nécessitent un appareil/navigateur) ; vérification visuelle RTL sur appareil.
- Charge : seule la lecture est mesurée (10 clients, base de démonstration). À faire : écritures, PDF, IA, grosse base, montée à des milliers d'utilisateurs.
**Limites connues** : code vérifié par la CI (pas compilé localement) ; chemin xgboost/shap non testé ; création de jeux et configuration OAA web uniquement (D-023) ; écart D-020 à valider.

## Phase 5 (paiement, GPS, consentements) : branche `phase-5-payment-gps`
**Fait**
- Logique pure testée (13 tests) : unités mineures et devises, remises, échéanciers à somme exacte, affectation aux échéances les plus anciennes, statut de facture, rappels aux jours exacts, signature de webhook (HMAC, anti-rejeu, hex strict), conciliation, statistiques de recouvrement ; fenêtre de consentement GPS (fuseau, jours, plage passant minuit), haversine, filtre de précision, géofencing par transitions, purge, intervalle 30 s.
- Tables SQL (RLS) : plans de frais, factures, échéances, paiements, événements webhook, reçus ; consentements, zones, positions chiffrées, état, événements, journal d'accès.
- API : plans de frais, facture automatique à l'inscription (calculée par `module-payment`, enregistrée par le cœur), factures, paiement en ligne avec `Idempotency-Key`, webhook public signé idempotent, paiements manuels (espèces avec QR signé, chèque, virement), reçus PDF FR/EN, rappels (job quotidien appelable), conciliation, statistiques, annulation ; GPS : consentement révocable avec plage et durée, politique d'envoi pour l'app élève, réception des positions, alertes aux tuteurs consentants, carte/historique/événements, journal d'accès, zones, purge. Adaptateurs : sandbox pour tous les prestataires, Stripe, Airtel Money et Moov Money (réels, non testés faute de compte).
- Web : pages Paiements (famille et comptabilité) et GPS (consentement, carte, événements, zones, journal). Mobile : écrans paiement (hors achat intégré), consentement parent avec carte, envoi de position élève au premier plan et en arrière-plan (intervalle imposé par le serveur), script `tool/configure_native.py` (permissions Android/iOS, modes d'arrière-plan) exécuté en CI.
- Les écritures de paiement, de quiz et de GPS ne sont jamais mises en file hors connexion (web et mobile) : seules les consultations le sont.
**Limites connues / reste à faire**
- Adaptateurs Airtel/Moov/Stripe réels non testés en conditions réelles (identifiants requis) ; Moov au format générique.
- Les positions GPS ne sont pas poussées en temps réel par WebSocket (la page parent interroge toutes les 15 s) ; géofencing évalué à chaque position reçue.
- Reçus PDF : ouverture sur le web ; sur mobile la liste des paiements est affichée mais le PDF n'est pas encore ouvert (à traiter en phase 7).
- Les nouveaux écrans mobiles (Phase 4 et 5) utilisent des textes FR/EN en dur et pas encore les fichiers ARB ; RTL à vérifier : à traiter en phase 7.
- Entitlements iOS (push, localisation) et projet Xcode propre : phase 7 (préparation des stores).
- Surpaiement non crédité (D-029). Rappels : pas encore de tâche planifiée automatique (endpoint prêt).
- Pas de test automatisé de l'envoi de position en arrière-plan sur appareil réel (nécessite émulateur/appareil).

## Phase 6 (orientation, visiteur, ministères, API publique, marketplace…) : branche `phase-6-extensions`
**Lot 6a (CI verte)** : orientation et stages, fiche BEPC/CEP, ressources et forums, espace visiteur public (site, inscription en ligne, contact, statistiques) : API, web, mobile, tests e2e.
**Lot 6b (CI verte)** : marketplace de modules (soumission, revue automatique, décision racine, installation avec consentement, mises à jour, avis, retrait), connecteurs ministères (Gabon : MEN, MESR ; sandbox et HTTP), comptes d'inspecteurs, API publique (OAuth2 client credentials, REST, GraphQL, quotas, portail `/developers`), webhooks sortants signés avec relance, modules du registre correspondants ; web (Ministères, API, Marketplace, Développeurs) et mobile (Ministères, Marketplace). 75 tests e2e API, 80 tests shared.
**Limites connues**
- Quotas API en mémoire (un seul processus) ; le connecteur HTTP ministériel est générique (à aligner sur les API réelles) ; sandbox des modules tiers : pas d'isolation conteneur.
- Préparation des transmissions et administration des clients API / soumission de modules : web uniquement (administration lourde, documenté).
- Pas de tâche planifiée automatique pour `run-due` ni pour la relance des webhooks (endpoints prêts).
**Lot 6c (CI verte)** : assistant pédagogique génératif (résumés, QCM → brouillon de quiz, exercices, traduction, aide à la correction validée, tuteur filtré par âge) et VR/AR (`xr_assets`, rattachés aux leçons et ressources, visite publique 360°, visionneuse WebXR et mobile) ; web (/assistant, /xr, leçons, site public) et mobile (assistant, tuteur, visionneuse). Tests : 87 shared, e2e API 6c.
**Limites 6c**
- Sans `LLM_MODE=live` les réponses sont simulées et signalées comme telles ; la traduction simulée ne traduit pas (marqueur seulement).
- Les fichiers 3D/360° sont référencés par adresse : le téléversement vers MinIO n'est pas encore branché dans l'interface.
- AR mobile : dépend d'ARCore / AR Quick Look de l'appareil ; non vérifié sur appareil réel (aucun émulateur ici).
- L'assistant mobile n'enregistre pas les QCM en brouillon (web seulement).
**Phase 6 terminée** côté code ; fusion dans `main` après CI verte.

## Phase 7 (qualité, sécurité, exploitation, stores) : branche `phase-7-quality`
**Livré (CI verte sauf mention)**
- Sécurité HTTP (`applySecurity`) : en-têtes, CSP, CORS strict, limites de débit (général et /auth), taille de corps ; tests e2e.
- Suppression de compte dans l'application, demande d'effacement d'un enfant par le parent, effacement d'un élève par l'établissement (`students:erase`) ; pages légales FR/EN (modèles à compléter).
- Seed de démonstration Gabon (`npm run seed:demo`) : 4 établissements (primaire, collège, lycée, université), comptes pour chaque rôle, notes dans l'échelle locale, idempotent, refusé en production ; test e2e. Comptes sans mot de passe en mode sandbox ; `npm run seed:keycloak` les crée dans Keycloak avec le même identifiant.
- **Connexion réelle OIDC code + PKCE** (web et mobile/AppAuth), `GET /auth/config`, realm Keycloak importable (`infra/keycloak`, jetons 5 min, rotation du refresh, MFA possible), renouvellement silencieux, déconnexion unique.
- **Hors ligne corrigé** : 5xx/429/jeton expiré ne sont plus rangés à tort dans le journal des conflits (écriture conservée, ordre gardé) ; clés d'idempotence de bout en bout (table `idempotency_keys`, intercepteur global, files web et mobile) ; règles de synchronisation partagées et testées (priorité aux notes des enseignants, fusion des absences) ; données hors ligne isolées par utilisateur (poste partagé).
- Tâches planifiées (`SchedulerService`) : purge GPS, purge du casier, rappels de paiement, transmissions ministères dues, relance des webhooks ; verrou consultatif PostgreSQL (un seul réplica par cycle) ; test e2e.
- Exploitation : `/metrics` Prometheus protégé par jeton, alertes (p95 > 200 ms, 5xx, API arrêtée), tableau Grafana, Sentry sans corps ni en-têtes, Dockerfiles API/web, compose complet (API, web, seed, Keycloak avec import du realm), manifestes Kubernetes durcis (non-root, NetworkPolicy, HPA, PDB, limite au bord). Corrigés : tests SQL montés dans l'init Postgres, port du service IA.
- Préparation des stores : icône et splash, signature release depuis `key.properties`, entitlements iOS, Fastlane (piste interne Play, TestFlight), workflows `release-android` / `release-ios`, dossier `store/`, `docs/PUBLICATION_STORES.md`.
- Tests IA (qualité, biais/équité) déjà présents dans `apps/ai/tests`.
**Reste à faire en Phase 7**
- Certificate pinning mobile ; base locale chiffrée (Drift/SQLCipher) : aujourd'hui files et caches dans le stockage sécurisé de l'appareil.
- Jeton FCM réel côté mobile (envoi simulé tant que Firebase n'est pas configuré) ; tests e2e web (Playwright) ; test de charge (script p95).
- Mobile : écrans EDT, notes et absences en saisie ; remplacement de professeur ; contrats/charge horaire.
**Limites connues**
- Limiteur de débit en mémoire (par réplica) : la limite partagée est portée par l'ingress (`limit-rps`) ; quotas API idem.
- Un jeton d'accès reste valide jusqu'à son expiration (5 min avec Keycloak) après suppression de compte ; la désactivation côté Keycloak se fait avec l'API d'administration (voir INTEGRATIONS).
- Les builds signés (AAB/IPA) ne sont pas exécutables sans vos secrets.

## Prochaine étape
Fusion de `phase-8-docs-finish` dans `main` (CI verte), puis traitement de la liste « Reste à faire » ci-dessus ; question ouverte : licence du dépôt (placeholder propriétaire en place).

## Livré en phase-9f-search
- Adaptateur de recherche Elasticsearch 8 (`SEARCH_MODE`, `ELASTICSEARCH_URL`) pour les ressources pédagogiques : index par établissement, analyseur français sans accents, indexation à la création et au report d'année, `POST /resources/reindex`, repli PostgreSQL. Tests unitaires (faux `fetch`) et test contre un vrai Elasticsearch en CI (`ES_URL_TEST`).
- Reste hors Elasticsearch : recherche du cahier de textes et des autres modules (PostgreSQL). RabbitMQ et TimescaleDB toujours non branchés (D-064).

## Livré en phase-9g-queue
- File d'attente RabbitMQ (`QUEUE_MODE`, `RABBITMQ_URL`) pour l'envoi des SMS et e-mails : file durable, reprises avec délai, file `.dead`, reconnexion du consommateur, repli en envoi direct, mode `inline` par défaut. Tests unitaires et tests contre un vrai RabbitMQ en CI (`RABBITMQ_URL_TEST`).
- Non couvert par la file : push, notifications internes, webhooks sortants (restent synchrones, avec leurs propres reprises). Pas d'outil de rejeu de la file `.dead` (à faire depuis la console RabbitMQ). TimescaleDB toujours non branché.

## Livré en phase-9h-timescale
- `gps_positions` en hypertable TimescaleDB (chunks d'un jour) si l'extension est installée, repli table ordinaire sinon ; tests de la CI dans les deux cas (job api-web avec Timescale, job web-e2e sans).
- Non fait : compression et rétention natives Timescale (voir D-068) ; migration des écoles existantes à lancer via `provision_tenant_schema` (documentée). Plus aucun service de l'infrastructure du cahier 4.2 n'est inutilisé, mais aucun n'a été éprouvé sous forte charge.

## Livré en phase-10-hardening
- Correctifs : SSRF du connecteur ministère (redirections suivies avec le jeton, adresses non vérifiées) ; image IA exécutée en root ; algorithmes OIDC non restreints ; corps compressés acceptés.
- Ajouts : vérification de configuration au démarrage en production, garde SSRF partagée avec les webhooks, job CI `security` (secrets, fichiers de signature, audit des dépendances), `docs/SECURITY.md`.
- Dépendances : Next 16 / React 19, nodemailer 10, firebase-admin 14 (API modulaire). Plus aucune faille critique.
- **Reste** : fenêtre DNS rebinding résiduelle sur les appels sortants ; test d'intrusion externe non réalisé.

## Livré en phase-10b-nest12
- Migration NestJS 10 → 12 (165 tests API, e2e Playwright et builds verts), images Docker en Node 22, audit des dépendances propre sans exception (D-071).
- Limite : Node ≥ 22.12 obligatoire pour l'API (chargement de modules ES par `require`).

## Livré en phase-10c-loadtest
- Test de charge des PDF, des écritures, de l'assistant IA et du calcul prédictif (`infra/loadtest/mixed.mjs`), exécuté en CI avec budgets ; résultats et limites dans `docs/PERFORMANCE.md`. Premier essai : trois scénarios en erreur (emploi du temps absent du seed, administrateurs non autorisés à saisir des absences — comportement attendu) ; le script génère maintenant l'emploi du temps et utilise des enseignants.
- Non mesuré : forte concurrence (milliers d'utilisateurs), base volumineuse, fournisseur de modèle de langage réel, WebSocket, paiements, import massif.

## Livré en phase-11-store-readiness
- CI : **compilation iOS en release sans signature** (runner macOS), **build AAB de release** (correction : le lint Android plantait sous JDK 17, JDK 21 requis), audit **WCAG 2.1 AA axe-core** sur 20 pages, **3 tests d'intégration Flutter sur émulateur Android** contre l'API réelle.
- Reste : IPA/AAB signés (vos secrets), essai sur appareils physiques (GPS arrière-plan, push FCM/APNs, AR), simulateur iOS, captures d'écran des stores.

## Phase 12 — mise en ligne du premier usage (26/11/2026)
Fait : schéma appliqué sur Supabase (83 tables par école, RLS forcée, empreinte de `provision_tenant_schema` identique au dépôt), hook de jeton Supabase Auth testé en base, connexion email + mot de passe (API, web, mobile), `render.yaml`, support `DATABASE_SSL_CA`, services Render API et web créés, CI verte.
Reste (action utilisateur) : activer le hook dans Supabase, créer le compte root et le lier (`link_account`), coller le certificat CA dans `DATABASE_SSL_CA`, premier test de connexion web. Voir `docs/MISE_EN_LIGNE.md`.
Limites : code de connexion web/mobile (mode `password`) non exécuté contre un vrai Supabase Auth ; flutter analyze/test exécutés par la CI uniquement ; adaptateurs externes simulés.


## Phase 14 — Console racine, géographie mondiale, comptes (2026-11-26)
**Fait** : données géographiques mondiales (250 pays, 172 k villes) ; activation d'un pays par configuration ; localisation des écoles (continent, province, ville) ; console racine web (`/root`, `/root/accounts`, `/root/geography`) ; le Super-Admin racine agit dans toute école via `X-Tenant` (audité) ; création des comptes d'école et réinitialisation de mot de passe sans clé service ; page « Mon compte » (changement de mot de passe) ; certificat SSL Supabase vérifié (`DATABASE_SSL_CA`) ; design system web.
**Tests** : `geo.service.spec`, `password.spec`, `root-console.e2e.spec` (35 suites / 180 tests verts en CI).
**Reste / limites** : intitulés de niveaux et examens des pays activés à adapter ; pas encore d'écran d'édition du référentiel d'un pays ; les comptes créés par l'API ne sont testés que sur la base Supabase (fonctions SQL appliquées et éprouvées par transaction annulée) ; la connexion d'un compte d'école n'a pas été essayée de bout en bout depuis cet environnement.

## Phase 15 — Espace personnel, géographie, rôles, corbeille
Fait : profil (photo, téléphone avec drapeau/indicatif, langue), personnalisation, synchronisation, sécurité (mot de passe visible, changement, 2FA TOTP), cloche avec compteur ; géographie éditable (continents, pays, provinces, villes, doublons signalés, drapeaux) ; matrice des rôles et permissions modifiable ; corbeille (établissements, comptes, géographie) avec restauration. SQL 110 et 111 appliqués sur Supabase.
Limites : pas de purge automatique à 90 jours (éléments seulement signalés « à supprimer ») ; la purge d'un établissement exige la saisie de son code ; « Vider la corbeille » ignore les établissements ; rôles personnalisés non créables, surcharges globales (pas par école) ; 2FA, changement de mot de passe et drapeaux (flagcdn) non testés en réel ; les écrans de gestion d'école (élèves, personnel, classes, matières, salles) restent à analyser : phase suivante.

## Phase 16 — Espaces par école et par niveau (2026-11-28)
**Fait** : menu calculé côté serveur selon droits, modules actifs et niveau (primaire / collège / lycée / université) ; vocabulaire et pages propres à chaque école (`/school/profile`) ; accueil public animé (effets 3D CSS, bandeaux), recherche pays/école, page pays (liste d'écoles ou message d'indisponibilité), site public de chaque école avec pages selon son niveau ; connexion depuis le site d'une école ; cloche de notifications + « tout marquer comme lu » ; pages de gestion de l'école (élèves, classes, matières, personnel, salles, utilisateurs, paramètres) ; administration des utilisateurs de l'école par rang (jamais au-dessus de soi, jamais soi-même) ; migration Supabase 112 appliquée. CI verte.
**Reste / limites** : droits individuels par utilisateur, « Déverrouiller », « Forcer le changement de mot de passe », historique des connexions et « Prendre le contrôle » non faits ; publicités de la plateforme statiques (pas encore gérées depuis la console) ; affectation matière↔classe↔enseignant sans écran dédié (API prête) ; application mobile pas encore adaptée à `/me/navigation` ni à l'accueil public ; 112 est propre à Supabase (hors CI).

## Phase 17 — Droits individuels, publicités gérées, affectations, mobile (terminée)

**Fait**
- Droits individuels par utilisateur (ajout/retrait, un admin ne donne que ce qu'il détient), verrouillage/déverrouillage, changement de mot de passe forcé (levé après vérification côté fournisseur d'identité), historique des connexions.
- « Prendre le contrôle » : aperçu en lecture seule, audité (`user.view_as`), bandeau avec bouton de sortie.
- Publicités de l'accueil gérées depuis la console racine (`platform_ads`, `GET /directory/ads`), repli sur les bannières intégrées.
- Écran d'affectation matière ↔ classe ↔ enseignant (`/school/assignments`).
- Mobile : menu serveur (`/me/navigation`), accueil public, annuaire des écoles, connexion par établissement.
- Migrations 113, 114, 115 appliquées sur Supabase ; CI verte (8 jobs) ; déploiements Render en ligne.

**Limites connues**
- « Prendre le contrôle » est en lecture seule, pas une usurpation complète.
- Le verrouillage est manuel (pas de verrouillage automatique après échecs).
- Les pages d'administration lourdes restent web uniquement ; le mobile ne change pas le mot de passe nativement (via les paramètres web).
- Migration 114 propre à Supabase, non testée avec des connexions réelles ; droits et view-as non testables en e2e en mode sandbox.
- La page `/school/classes` utilise `students:read` alors que l'API exige `schedule:read`.
- La console racine (liste des utilisateurs) n'a pas encore les contrôles de verrouillage/droits.

## Phase 18 — Super-admin root sans limite (terminée)

**Fait**
- Le root voit toutes les pages de l'application, même celles dont le module n'est pas activé dans l'école.
- « Voir comme » dans la barre du haut : le root ouvre l'école comme n'importe quel rôle (Super-Admin d'école, admin, direction, enseignant, assistant, comptable, élève, parent, inspecteur), même si aucun compte n'existe encore pour ce rôle.
- « Prendre le contrôle » : pour le root, ce n'est plus en lecture seule. Il peut agir à la place d'un utilisateur ; chaque action est tracée à son nom (`user.view_as_action`). Les autres administrateurs restent en lecture seule.
- Console des comptes : boutons « Droits et accès » et « Prendre le contrôle » sur chaque compte d'école.
- Page `/school/classes` : droit corrigé (`schedule:read`), aligné sur l'API.

**Limites connues**
- Le compte root reste immuable (suppression et modification impossibles), comme l'exige le cahier des charges (11.2). Ce n'est pas une limite d'accès.
- Mobile : un root se connecte avec un code d'école et voit toutes les pages, mais le sélecteur « Voir comme » n'existe que sur le web.
- Nouveaux fonctionnements d'école (discipline, conseil de classe, cantine, transport, bibliothèque, infirmerie) : pas encore faits.

## Phase 19 — Hiérarchie des rôles, permissions en français, années scolaires (terminée)

**Fait**
- Rôles : root (toute la plateforme) → super-admin de pays (toutes les écoles de SON pays, jamais un autre pays) → administrateur d'école (son école seulement, peut créer d'autres administrateurs). Le « super-admin d'école » n'est plus proposé (les anciens comptes fonctionnent comme administrateurs).
- Le root nomme les super-admins de pays (page `/root/country-admins`) ; chacun a sa console « Écoles du pays » (`/country`) : liste, création, activation, ouverture d'une école. Le pays vient de la table `country_admins` et du jeton (claim `country`).
- Matrice des rôles et permissions : libellés complets en français et en anglais (groupes et permissions), le code technique reste visible en petit.
- Années scolaires : table `school_years`, année par défaut déduite du calendrier du pays (données, pas code) ou choisie à la création de l'école, page « Années scolaires » (ouvrir une année, reprendre les classes promues au niveau suivant, changer d'année en cours). Les pages classes, notes académiques et ministère utilisent l'année de l'école.
- Migrations 116, 117, 118 appliquées sur Supabase ; CI verte ; déploiements en ligne.

**Limites connues / reste à faire**
- Les rôles et permissions personnalisés par pays (créer un rôle à la main, permissions propres à un pays) ne sont pas encore faits : la matrice reste globale.
- La reprise d'année copie les classes ; la promotion des élèves et la reprise des frais restent à faire.
- La 117 remplace la fonction de jeton de connexion : testée par CI seulement dans l'API (mode simulé), pas encore avec un vrai compte de pays.
- Modules d'école manquants : discipline, conseil de classe, cantine, transport, bibliothèque, infirmerie, LMS, classes virtuelles, devoirs/examens surveillés, présence QR/RFID, formations et inscriptions en ligne, diplômes QR, PayPal, marque blanche, « Voir comme » sur mobile.

## Phase 20 — Rôles et permissions par pays, rôles personnalisés
**Fait**
- Permissions des rôles propres à chaque pays : couche pays au-dessus des règles globales (`role_permission_overrides.country_code`, '' = tous les pays). Le Super-Admin de pays (`roles:manage`) modifie uniquement les rôles de son pays ; le root édite les règles de base ou celles de n'importe quel pays (`?country=`).
- Droits non cessibles (`tenants:manage`, `country:manage`, `roles:manage`) jamais accordables à un rôle ; on ne peut pas donner un droit qu'on ne détient pas ; le rôle du Super-Admin de pays n'est pas modifiable par lui-même.
- Rôles personnalisés par pays (table `custom_roles`, base = rôle standard pour garder les règles de portée) : création, édition des permissions, attribution à une personne d'une école du pays (`user_custom_roles`), suppression.
- Écran web `/root/roles` (choix du pays pour le root) et `/country/roles` (Super-Admin de pays) ; migration `119_country_roles.sql` (CI + docker-compose) ; tests unitaires et e2e.
**Reste à faire**
- Interface d'attribution d'un rôle personnalisé à une personne (l'API `PUT /roles/custom/assign/:tenant/:userId` existe ; pas encore d'écran ni de choix à la création de compte, ni côté mobile).
- Modules de vie scolaire (discipline, conseil de classe, cantine, transport, bibliothèque, infirmerie), puis les autres modules du cahier élargi.
**Problèmes connus**
- Le jeton ne porte pas le rôle personnalisé : il est lu en base (cache 5 s).

## Phase 21 — Vie scolaire (discipline, conseil de classe, cantine, transport, bibliothèque, infirmerie)
**Fait**
- Module `module-school-life` : tables par école (migration `120_school_life.sql`, fonction `provision_school_life`), API `/life/:ressource` (liste, création, modification, suppression validées), droits par rôle, isolation par élève/parent, enseignants limités à leurs classes, capacités (exemplaires, places), décisions de conseil closes après validation, audit.
- Écrans web par module (menus Gestion de l'école), attribution d'un rôle personnalisé dans la fiche d'un compte, tests e2e.
**Reste à faire**
- Mobile : écrans de ces six modules (le mobile découvre le module via la navigation du serveur mais n'a pas encore les écrans).
- Notifications automatiques (sanction validée, retenue, passage à l'infirmerie, retard de livre) ; facturation de la cantine et du transport via le module paiement.
- Export PDF du procès-verbal du conseil de classe.

## Phase 22 — Écrans mobiles vie scolaire et reconduction des élèves
- Fait : écrans Flutter pour discipline, conseil de classe, cantine, transport, bibliothèque, infirmerie (hors ligne en lecture, test widget).
- Fait : `POST /school/years/:label/promote` (passage au niveau supérieur, redoublement selon conseils validés, diplômés, création des classes manquantes, factures d'inscription, audit) + bouton « Reconduire les élèves » sur /school/years + test e2e.
- Reste : notifications (sanction, infirmerie, livre en retard), facturation cantine/transport, PV du conseil en PDF, LMS, devoirs/anti-plagiat, examens/e-surveillance, QR/RFID, diplômes à QR, PayPal, marque blanche, sélecteur « Voir comme » mobile.

## Phase 23 — Notifications vie scolaire, PV du conseil, facturation cantine/transport
- Fait : notifications famille (push/in-app, e-mail/SMS selon le type) pour sanction validée, passage à l'infirmerie (marque `guardian_notified`), livre en retard (`POST /life/loans/remind`, appel manuel).
- Fait : PV du conseil de classe en PDF FR/EN (`GET /life/councils/:id/pv`, direction et professeur de la classe ; « PROJET » tant que non validé).
- Fait : facturation des abonnements cantine/transport via le module paiement (`POST /life/{canteen|transport}-subscriptions/:id/invoice`), boutons web, test e2e phase23.
- Limite connue : la relance des prêts en retard est déclenchée à la demande (pas encore planifiée par le scheduler) ; pas de dé-doublonnage entre deux relances.
- Reste : LMS, devoirs/anti-plagiat, examens/e-surveillance, QR/RFID, diplômes à QR, PayPal, marque blanche, « Voir comme » mobile.

## Phase 24 — LMS (cours en ligne, classes virtuelles, devoirs, examens surveillés)
- Module `module-lms` + migration 121 ; écrans web et mobile ; règles pures testées (plagiat, correction, surveillance).
- Reste : lien examens en ligne ↔ gamification/OAA.

## Correctif — révocation immédiate des comptes
- Migration 122 `session_alive` ; `SessionCheck` (cache 5 s, `SESSION_CHECK_TTL_MS`) vérifié dans `CoreGuard` : compte désactivé/verrouillé, supprimé ou session fermée → 401 « session revoked ».
- Web et mobile se déconnectent automatiquement (message sur /login?reason=revoked côté web).

## Phase 26 — Pointage par badge (QR / RFID)
- Migration 123 (`access_badges`, `attendance_scans`, fonction `provision_attendance_scan`), permission `badges:manage` (admin, direction).
- API `/attendance` : émission/révocation de badges (code opaque, QR en SVG), scan avec règle de retard (tolérance et seuil d'absence paramétrables), retard/absence enregistrés dans les absences, clôture de l'appel, appel du jour.
- Web `/attendance` (caméra via BarcodeDetector si disponible, lecteur RFID ou saisie) ; mobile : saisie/lecteur RFID, appel du jour, clôture.
- Reste : scan caméra sur mobile (plugin `mobile_scanner` + permissions) ; lecteur NFC natif.

## Phase 27 — Diplômes, certificats et attestations à QR vérifiable
- Migration 125 (`diplomas`, séquence de numéros de série par école, `provision_diplomas`), permissions `diplomas:manage` (admin, direction) et `diplomas:read` (élève, parent).
- API `/diplomas` (émission, liste restreinte au titulaire, annulation motivée, PDF avec QR) et page publique `GET /public/:school/diplomas/verify/:token` (nom réduit, valide/annulé) ; web `/diplomas` et `/verify/[school]/[token]` ; mobile : liste avec numéro et adresse de vérification.
- Variable à renseigner : `PUBLIC_WEB_URL` (adresse publique du site web encodée dans le QR).
- Correctif : les services vie scolaire, LMS, pointage et diplômes partagent le pool PostgreSQL commun.
- Reste : téléchargement du PDF sur mobile (visionneuse PDF native).

## Phase 28 — PayPal et devises supplémentaires
- Migration 126 (`public.exchange_rates` avec parité EUR/XAF et EUR/XOF, colonnes `charge_*` sur les paiements, PayPal ajouté aux pays), `PaypalProvider` (commande, capture à l'approbation, vérification de signature par PayPal) et simulation sandbox.
- Conversion automatique vers une devise acceptée par la passerelle (arrondi au-dessus), montant débité contrôlé au webhook ; API `GET/PUT /payments/rates` ; web et mobile affichent le montant débité ; mobile ouvre la page de paiement (url_launcher).
- Reste : écran de saisie des taux (API seulement), autres passerelles (Orange Money, Wave, MTN MoMo).

## Phase 29 — White label (fusionnée, migration 127 appliquée)
- Fait : image de marque par école et par groupe d'écoles (nom, slogan, couleur contrôlée WCAG, logo PNG/JPEG/WebP ≤150 Ko), règles (inscription en ligne, annuaire public, classement, messagerie parents) avec verrous de groupe, domaine personnalisé unique par école ; API publique `GET /public/:school/branding` et `/public/branding?host=`, administration école `/branding`, plateforme `/school-groups`, `/tenants/:slug/domain` ; écran web `/branding` + thème appliqué dynamiquement ; mobile : couleur de l'école appliquée après connexion.
- Règles appliquées : `online_enrolment` (candidature publique refusée en 403) et `public_directory` (école retirée de l'annuaire).
- Reste : règles `student_ranking` et `parent_messaging` à brancher dans OAA/messagerie ; logo dans l'en-tête des PDF ; écran racine web pour groupes/domaines (API prête) ; DNS/TLS du domaine personnalisé à configurer côté hébergeur (voir docs/INTEGRATIONS.md).

## Phase 30 — Règles de marque branchées, logo sur les diplômes (fusionnée)
- `student_ranking` (classement OAA masqué) et `parent_messaging` (parents ne peuvent plus ouvrir de conversation) appliqués ; logo, nom et couleur de l'école sur l'en-tête des diplômes PDF.
- Reste : logo sur bulletins/reçus ; écran racine web des groupes/domaines (API prête) ; inscription en ligne/formations/demandes d'admission, sélecteur « Voir comme » mobile, attribution de rôles personnalisés sur mobile, relances de prêts planifiées, lien examens en ligne/OAA, écran admin des taux de change, passerelles Orange Money/Wave/MTN MoMo, scan QR caméra mobile, PDF diplômes mobile.

## Phase 31 — Relances de prêts planifiées, écrans racine et taux de change (fusionnée)
- Relances de prêts en retard exécutées par le planificateur (job `loan_reminders`), dédupliquées (`LOAN_REMINDER_DAYS`, 7 par défaut) ; écran web racine `/root/white-label` (groupes, membres, domaines) ; écran web `/payments/rates` (taux de change).
- Reste : candidatures/formations en ligne, « Voir comme » et rôles personnalisés sur mobile, lien examens en ligne/OAA, passerelles Orange Money/Wave/MTN MoMo, scan QR caméra mobile, PDF diplômes mobile, logo sur bulletins/reçus.

## Phase 32 — Examens en ligne reliés à la gamification/OAA, passerelles Orange Money/Wave/MTN MoMo (fusionnée)
- Un examen en ligne rendu donne un résultat « exam » (XP, badges, défis) et met à jour l'OAA (`GamificationService.recordOnlineExam`, idempotent par tentative).
- Adaptateurs réels Orange Money, Wave (signature `Wave-Signature`) et MTN MoMo + tests de webhooks ; variables dans docs/INTEGRATIONS.md. Les appels sortants restent à valider sur un compte marchand réel.
- Reste : candidatures/formations en ligne, « Voir comme » et rôles personnalisés sur mobile, scan QR caméra mobile, PDF diplômes mobile, logo sur bulletins/reçus.

## Phase 33 — Mobile : scan QR caméra, PDF diplômes, « Voir comme » et rôles personnalisés (fusionnée)
- Scan QR par caméra (`mobile_scanner`, permissions déjà déclarées par `tool/configure_native.py`) pour les badges d'assiduité ; téléchargement du PDF des diplômes ; écran natif `/school/users` : « Voir comme » une personne (ou un rôle pour le root) avec bandeau et sortie, cache séparé par vue, réinitialisé à la déconnexion ; attribution des rôles personnalisés du pays.
- Non vérifié ici : le scan caméra et le PDF sur appareil réel (CI : analyse + tests unitaires seulement).
- Reste : candidatures/formations en ligne ; logo sur bulletins/reçus ; boutons PV/relance/facture sur les écrans vie scolaire mobiles.


## Phase 34 — Formations et demandes d'information d'admission
- Fait : catalogue de formations par établissement (migration 128, `formations`, `info_requests`, `visitor_applications.formation_id`), API publique (`GET /public/:school/formations`, `POST /public/:school/info-request`, antispam + consentement), choix de formation et contrôle des places à la candidature, API de gestion (`/formations`, permission `applications:manage`, audit), web : liste publique avec « Demander des informations » et « Candidater », écran admin `/formations`.
- Mobile : le site public de l'établissement affiche le catalogue avec « Informations » (formulaire avec consentement), écran natif `/formations` (création, modification, suppression, demandes à traiter). Aucune limite connue.

## Phase 35 — Logo sur les PDF, actions « vie scolaire » sur mobile
- Fait : logo et couleur de l'établissement (white label) sur les bulletins et les reçus PDF (`BrandingService.letterhead`, test `letterhead.spec.ts`) ; mobile : PV de conseil de classe en PDF, facturation des abonnements cantine/transport, relance des prêts en retard (comme sur le web).
- Limite connue : téléchargement PDF et boîtes de dialogue non testés sur appareil réel (analyse et tests Flutter en CI).

## Phase 38 — Audit de sécurité et tests d'intrusion
- Fait : batterie de tests d'intrusion en CI (jetons forgés, inter-établissements, élévation de privilèges, surface anonyme figée, fuzzing de toutes les routes), en-têtes de sécurité du site web (CSP, anti-cadrage), téléchargements sûrs, erreur 500 des cours en ligne corrigée, sauvegarde Android désactivée. Détail dans `docs/SECURITY.md`.
- Limite connue : pas de test contre la production elle-même ; test d'intrusion par un tiers indépendant recommandé avant ouverture aux établissements réels.

## Phase 40 — Toutes les pages de chaque rôle (vérifié en CI)
- Test web `e2e/role-pages.spec.ts` : 7 rôles dans `ga_lycee`, plus primaire, collège et université (18 combinaisons) ; chaque entrée du menu affiché est ouverte, échec sur erreur de page, erreur console, requête 400, écran d'erreur, page vide, retour à la connexion.
- Défauts trouvés et corrigés : identifiant sandbox non-UUID côté web (400 sur les notifications), emploi du temps / quiz / classements en 400 pour un compte sans élève ou classe rattachés (résultat vide désormais), clé GPS absente de la CI.
- Test mobile `test/menu_coverage_test.dart` : chaque page du menu partagé est un écran natif routé ou une page de gestion web déclarée.
- Reste : personnalisation du tableau de bord par utilisateur (ordre, masquage, favoris), guide de mise en service d'une nouvelle école.

## Phase 41 — Accueil personnalisable
- Chaque personne choisit sur son accueil (web et mobile) ses pages favorites (12 max), les blocs affichés ou masqués et leur ordre ; enregistré dans le profil (`favorites`, `home_hidden`, `home_order`, validés par l'API, fusionnés avec les réglages d'affichage) et donc retrouvé sur un autre appareil.
- Tests : logique pure (web, partagée via test de parité, et Dart), e2e API (validation, fusion), e2e web (persistance après rechargement).
- Limite : sur mobile hors connexion, le choix n'est gardé que pour la session.

## Phase 42 — Mise en service d'une nouvelle école
- `GET /settings/onboarding` (droit `school:configure`) : liste de 10 étapes calculée sur les données réelles (identité, barème, année, matières, classes, salles, personnel, élèves, emploi du temps publié, site public ; barème et site facultatifs). Affichée sur l'accueil web et mobile des administrateurs tant que les étapes obligatoires ne sont pas faites.
- Guide : `docs/GUIDE_MISE_EN_SERVICE_ECOLE.md` (FR/EN). Test e2e API (droits, isolation entre écoles, calcul).
- Test navigateur (phase 43) : une école neuve est créée, l'administrateur voit la carte, l'étape « Identité » passe à « fait » après l'enregistrement de l'identité visuelle.

## Phase 44 — Parcours réels dans le navigateur
- `e2e/journeys.spec.ts` : la direction pointe une absence dans l'interface et le résumé d'assiduité l'incrémente ; l'élève ne peut pas pointer (bouton inactif). Les autres parcours inter-rôles (notes, justification, messagerie, notifications) restent couverts au niveau API (`pedagogy`, `comms`).
- Reste : parcours navigateur pour notes, justification parent, messagerie et paiement ; appareils réels et comptes de paiement réels.

## Phase 45 — Parcours famille : absences et justificatifs
- Lacune comblée : l'API savait justifier et valider une absence mais aucun écran ne le permettait, et la page web Absences ne servait qu'au personnel. Nouveaux : `GET /students/:id/absences`, `GET /justifications` (direction), refus d'une seconde justification tant qu'une décision est en attente.
- Web : page Absences adaptée au rôle (pointage + justificatifs à traiter pour le personnel ; assiduité, liste, justification pour élève/parent). Mobile : l'assiduité affiche le résumé, chaque absence et son statut, et permet au parent de justifier (connexion requise). Validation par la direction : web seulement.
- Bug corrigé : `/me/students` renvoyait les camarades de classe d'un élève ; seule la liste des classes d'un enseignant reste élargie.
- Connexion de démonstration : l'élève, le parent et l'enseignant démo se connectent avec le compte réellement rattaché dans les données de départ (jusque-là, aucun enfant ni élève n'était rattaché, donc les tests de pages familles ne voyaient rien).
- Tests : API (liste, droits, double justification, `/me/students`), navigateur (parent justifie, direction accepte, parent voit le résultat ; élève voit son dossier).
- Reste : mêmes vues famille pour Notes/Bulletins sur le web (la page Notes ne sert encore qu'au personnel), validation mobile, paiement.

## Phase 46 — Notes : vue famille sur le web
- La page Notes s'adapte au rôle : personnel (créer une évaluation, saisir) ; élève/parent (bulletin de chaque enfant par période, dans l'échelle de l'école, PDF).
- Tests navigateur : parent et élève lisent le bulletin (moyenne générale en /20 pour le lycée gabonais) sans voir la saisie ; la direction crée une évaluation et enregistre une note.
- Reste : parcours paiement dans l'interface, validation des justificatifs sur mobile, appareils réels.

## Phase 47 — Parcours paiement dans le navigateur
- Test : un parent voit la facture de son enfant dans la devise de l'école (FCFA), paie par Mobile Money (bac à sable), confirme l'opérateur simulé et obtient le bouton Reçu.
- Bug réel corrigé : la page web Paiements envoyait deux en-têtes `Idempotency-Key` (le sien et celui du client API), l'API rejetait donc chaque paiement (« invalid Idempotency-Key ») : **le paiement par le web ne fonctionnait pas du tout** avant ce correctif. Le mobile n'était pas concerné.
- CI : l'API du test navigateur reçoit `PAYMENT_WEBHOOK_SECRET` (déjà présent en production sur Render).
- Reste : paiement réel auprès d'un opérateur (identifiants requis), validation des justificatifs sur mobile, appareils réels.

## Phase 48 — Parcours navigateur : messagerie et cahier de textes
- Fait : parcours e2e « un parent écrit à l'enseignant, l'enseignant répond, le parent lit la réponse » ; parcours « l'enseignant publie une séance avec devoir, l'élève la lit et ne peut pas publier ».
- Corrigé : le formulaire « Nouvelle séance » n'apparaît plus que pour les rôles ayant `lessons:write` (nouvelle capacité `lessons_write` dans `/me/abilities`) ; le directeur garde le visa mais ne saisit pas.
- CI : `MESSAGE_KEY` ajouté au démarrage de l'API pour web-e2e et mobile-e2e.
- Reste : validation des justificatifs sur mobile, écrans élève (jeux, OAA) en parcours, essais sur appareils réels et avec identifiants fournisseurs.

## Phase 49 — Parcours élève dans le navigateur
- Fait : parcours e2e « l'élève joue un quiz publié par un enseignant de sa classe et voit son score et son XP ».
- Reste : parcours OAA côté élève, validation des justificatifs sur mobile, essais sur appareils réels et avec identifiants fournisseurs.

## Phase 50 — Validation des justificatifs sur mobile
- Fait : l'écran Absences de l'application mobile affiche, pour les rôles ayant `absences:validate` (nouvelle capacité dans `/me/abilities`), la liste « Justificatifs à valider » avec Accepter / Refuser (connexion requise, comme sur le web). Test d'intégration Android : la direction voit la section.
- Limite : la décision n'est pas mise en file hors ligne (elle exige une connexion) ; non testé sur appareil réel.
- Reste : parcours OAA côté élève, essais sur appareils réels et avec identifiants fournisseurs.

## Phase 51 — OAA visible par l'élève et le parent sur le web
- Constat : sur le web, `/oaa` n'offrait que la liste par classe et les pénalités (réservées au personnel) ; un élève ou un parent ne voyait pas son propre score, contrairement au mobile.
- Corrigé : pour les rôles élève et parent, la page affiche le score de leur(s) enfant(s) dans l'échelle active, les seuils et l'historique, sans liste de classe ni pénalités. Parcours e2e pour les deux rôles.
- Reste : essais sur appareils réels et avec identifiants fournisseurs ; confirmation de la connexion en production depuis un navigateur.

## Phase 52 — Parcours stage (orientation)
- Fait : parcours e2e « l'élève demande un stage, la direction le valide, l'élève le voit approuvé et peut le démarrer ». Aucun défaut applicatif trouvé : seuls des sélecteurs de test étaient ambigus.
- Vérifié : `main` (8665dd9) vert en CI et déployé sur Render (API et web).
- Reste : essais sur appareils réels et avec identifiants fournisseurs ; confirmation de la connexion en production depuis un navigateur.

## Phase 53 — Accès complet du Super-Admin racine
- Test e2e : le root ouvre chaque route de l'application (64, menu et pages hors menu) dans deux écoles, voit les formulaires de gestion (absences, séances, notes, OAA, messages, orientation) et peut activer puis utiliser les modules ministère, API publique et marketplace.
- Corrigé : temps réel de la messagerie refusé au root (il nomme désormais l'école dans la connexion) ; classement `/play` en 403 pour le root et les Super-Admin de pays ; pages ministère, API publique et marketplace : message clair « Module non activé pour cette école » au lieu d'une erreur brute.
- Exception documentée (D-074) : position GPS en direct soumise au consentement d'un parent, même pour le root — **révisée en phase 55 : le root la voit sans consentement, chaque consultation journalisée**.
- Limite : le test porte sur le web ; la navigation du root sur mobile n'est pas couverte par un test dédié.

## Phase 54 — Capacités du root vérifiées côté API (donc web et mobile)
- Test API : le Super-Admin racine obtient toutes les capacités de `/me/abilities` (les 8 booléens) dans une école qu'il nomme, et ouvre les routes de réglage, de classes et d'élèves. Les écrans web et mobile sont pilotés par ces capacités, donc aucun écran ne lui est masqué.
- Vérifié avant : `main` (2234727) vert en CI et déployé sur Render (API et web).
- Limite : pas de test d'interface mobile avec un compte root (le sandbox ne délivre jamais de jeton root, par conception ; le root se connecte au mobile par OIDC avec un code d'école).

## Phase 55 — Le root voit le GPS sans consentement (D-074 révisée)
- Décision du propriétaire : le Super-Admin racine voit la position en direct, l'historique et les événements d'un élève sans consentement parent. Parents, direction et autres rôles restent soumis au consentement (test : tous les autres rôles gardent le 403).
- Garde-fous : chaque consultation du root est journalisée (`root_view_live`, `root_view_history`, `root_view_events`) et visible par les parents dans le journal d'accès ; la politique de confidentialité (FR/EN) l'indique.
- À valider : la base légale (loi gabonaise n°001/2011 modifiée par la loi n°025/2023) avec un conseil local ; les déclarations « Data safety » / « App Privacy » des stores doivent mentionner cet accès administrateur (docs/PUBLICATION_STORES.md, à relire avant soumission).
- Reste : test d'interface mobile avec un jeton root signé (le sandbox n'en délivre pas).

## Phase 56 — Déclarations des stores et accès administrateur au GPS
- `store/DATA_SAFETY.md` : l'accès du Super-Admin racine à la localisation (D-074) est déclaré pour Google Play et Apple, avec la réserve juridique à valider.
- Vérifié : `main` (4fb19f7) vert en CI après relance d'un job d'émulateur Android (échec d'infrastructure, pas du code) ; Render « live » pour l'API et le web.

## Phase 57 — Mobile : reprise de session et connexion du root
- Corrigé : `restore()` n'était appelé nulle part, donc fermer puis rouvrir l'application (même hors ligne) obligeait à se reconnecter ; la session enregistrée est maintenant reprise au démarrage (modules rechargés quand la connexion revient).
- Corrigé : en mode mot de passe, un compte sans école dans son jeton (le Super-Admin racine) était refusé ; un champ optionnel « code établissement » permet au root de choisir l'école (`resolveSchool`, testé en unitaire).
- Tests : unitaires (`root_school_test.dart`), intégration Android (reprise après réouverture ; le root, avec un jeton signé par `infra/ci/root-token.js`, voit les écrans de la direction et la validation des justificatifs).

## Phase 58 — Synchronisation du rapport final
- `docs/RAPPORT_FINAL.md` : lignes GPS (accès du root, journal, réserve juridique) et hors ligne (reprise de session) mises à jour.
- Vérifié : `main` (4362bd3) vert en CI et déployé sur Render (API et web).

## Phase 59 — Parcours comptable et inspecteur
- Fait : parcours e2e « le comptable enregistre un paiement en espèces et obtient un numéro de reçu » ; « l'inspecteur lit les séances sans pouvoir rien modifier (pas de formulaire, pas d'élèves, pas de paiements ni de notes dans le menu) et perd l'accès dès que l'administrateur révoque son compte ».
- Précisé : les comptes inspecteurs sont créés par l'administration (la direction valide les transmissions ministérielles) ; aucun défaut applicatif trouvé dans ces deux parcours.

## Phase 60 — Parcours assistant d'éducation
- Fait : parcours e2e « l'assistant d'éducation pointe une absence, refuse un justificatif insuffisant ; le parent voit le refus et peut envoyer un nouveau motif » (l'assistant n'a pas de formulaire de saisie de séances). Aucun défaut applicatif trouvé.
- Vérifié : `main` (1991a92) vert en CI et déployé sur Render (API et web).

## Phase 61 — Parcours du visiteur public et de l'administrateur
- Constat : **accepter une demande d'inscription en ligne comportant une date de naissance échouait** (« birth_date must be YYYY-MM-DD ») : la date était lue comme objet puis mal formatée. Corrigé (lecture en texte côté SQL) ; aucune inscription en ligne avec date de naissance n'aurait pu aboutir en production avant ce correctif.
- Tests e2e : le visiteur candidate sans compte, l'administrateur accepte, l'élève est créé (OAA et facture initialisés) ; le formulaire public refuse l'envoi sans consentement.
- Vérifié : `main` (7db99b4) vert en CI et déployé sur Render.

## Phase 62 — L'élève accepté existe vraiment
- Le parcours d'inscription en ligne vérifie maintenant, après l'acceptation, que l'élève est dans la classe choisie et qu'une facture d'inscription a été émise ; le test attend que la page publique soit prête avant de remplir (un aléa de chargement faisait échouer la première tentative).
- Vérifié : `main` (67d6a9d) vert en CI et déployé sur Render, donc le correctif de la date de naissance (phase 61) est en production.
- Reste : parcours de candidature à une formation universitaire jusqu'à l'acceptation ; essais sur appareils réels et avec identifiants externes.

## Phase 63 — Candidature à une formation universitaire
- Parcours vérifié de bout en bout : l'administrateur de l'université publie une formation d'une seule place ; le visiteur clique « Candidater » sur la page publique (la formation est présélectionnée) et envoie sa candidature sans compte ; l'administrateur l'accepte et l'étudiant est créé ; la formation passe à « Complet », le bouton « Candidater » disparaît et une seconde candidature est refusée (409).
- Défaut réel corrigé : la liste des candidatures du personnel n'indiquait pas la formation demandée ; elle l'affiche maintenant (jointure sur `formations`). La première version de ce correctif provoquait une erreur 500 sur `/visitor` quand les tables `formations` n'étaient pas encore provisionnées dans le processus (provisionnement à la demande) ; le provisionnement est appelé avant la requête, ce qui évite aussi ce risque en production.
- Reste : connexion de l'étudiant accepté ; équivalents mobiles de la messagerie, des séances et des quiz ; essais sur appareils réels et avec identifiants externes ; confirmation par l'utilisateur de la connexion en production après le correctif CSP.

## Phase 64 — Messagerie mobile : démarrer une conversation
- Écart corrigé : l'application mobile ne permettait que de lire et de répondre ; on ne pouvait pas ouvrir une conversation (le web le permettait). Nouvel écran « Nouvelle conversation » (destinataire pris dans l'annuaire, objet, message ; envoi mis en file hors connexion avec la même clé d'idempotence ; refus de l'API affiché si la règle « qui peut écrire à qui » l'interdit). La liste se rafraîchit au retour.
- Test d'intégration sur émulateur : la direction ouvre Messages, crée une conversation et la retrouve dans la liste. Il a révélé un débordement d'affichage du sélecteur de destinataire (118 px), corrigé (`isExpanded`).
- Limite : le temps réel (Socket.IO) n'est pas branché côté mobile pour la messagerie ; la liste se met à jour à l'ouverture et au retour d'écran, les notifications push signalent les nouveaux messages.
- Reste : mobile pour séances/quiz élève ; création du compte de connexion d'un étudiant accepté ; essais sur appareils réels et avec identifiants externes ; confirmation de la connexion en production après le correctif CSP.

## Phase 65 — Cahier de textes mobile : écriture par l'enseignant
- Écart corrigé : sur mobile, le cahier de textes était en lecture seule. Un enseignant (capacité `lessons_write`, la même que sur le web) voit maintenant un bouton « Nouvelle séance » : classe, matière, titre, contenu, devoirs ; hors connexion, l'entrée est mise en file et envoyée avec sa clé d'idempotence. Un élève lit le cahier sans bouton d'écriture.
- Défaut réel corrigé : la connexion sandbox du mobile ne demandait pas l'identité de démonstration (`demo: true`, comme le web) ; l'enseignant, l'élève et le parent de test n'avaient donc aucune classe ni enfant rattaché sur mobile. Cela ne concerne pas la production (Keycloak fournit les attributs).
- Tests d'intégration sur émulateur : l'enseignant écrit une séance et la retrouve dans la liste ; l'élève n'a pas de bouton d'écriture.
- Reste : quiz élève côté mobile (parcours complet) ; création du compte de connexion d'un étudiant accepté ; essais sur appareils réels et avec identifiants externes ; confirmation par l'utilisateur de la connexion en production (non vérifiable depuis ma session : accès réseau refusé, aucun journal d'erreur côté Render).

## Phase 66 — Quiz élève sur mobile, parcours complet
- Test d'intégration sur émulateur : l'enseignant (jeton limité à la classe de l'élève) crée et publie un QCM par l'API ; l'élève ouvre Jeux, choisit le quiz, répond et voit « Score 100/100 ». Aucun défaut applicatif révélé : le seul échec venait du test (le sujet du jeton enseignant doit être un UUID, comme dans le test web).
- Reste : création du compte de connexion d'un étudiant accepté ; essais sur appareils réels (GPS en arrière-plan, push) et avec identifiants externes ; confirmation par l'utilisateur de la connexion en production.

## Phase 67 — Compte de connexion d'un élève accepté
- Constat : l'acceptation d'une candidature crée la fiche élève mais pas de compte ; et la création d'un compte (`POST /school/users`) ne rattachait pas le compte à la fiche. Or les droits du jeton (classe, élève, enfants) viennent de l'annuaire de l'école : un compte « élève » sans rattachement ouvrait une école vide.
- Corrigé : `POST /school/users` accepte `student_id` (compte élève → fiche, classe, nom ; la fiche reçoit `user_id`), `child_ids` (parent → enfants) et `class_ids` (enseignant / assistant → classes). Les rattachements sont validés AVANT la création du compte (élève inconnu, déjà rattaché, rôle incohérent → 400, aucun compte créé). Sur la page Visiteur, un bouton « Créer le compte de connexion » apparaît sur les candidatures acceptées (e-mail demandé, mot de passe temporaire affiché).
- Test API (CI) : sept refus de rattachement invalides. Limite : la création réelle d'un compte exige les fonctions Supabase (501 en CI locale), donc le cas nominal (compte créé + annuaire rempli) n'est pas exécuté en CI ; il doit être vérifié en production avec un compte d'essai.
- Limite d'interface : la saisie de l'e-mail utilise une boîte de dialogue du navigateur (`prompt`) ; à remplacer par un formulaire accessible si vous le souhaitez. Le formulaire « Nouvel utilisateur » de la page Utilisateurs n'a pas encore de champ de rattachement (l'API le permet).
- Reste : essais sur appareils réels et avec identifiants externes ; confirmation de la connexion en production.

## Phase 68 — Formulaire « Nouvel utilisateur » : rattachement aux fiches
- Le formulaire de la page Utilisateurs propose, selon le rôle, la fiche élève rattachée (élève), les enfants (parent, choix multiple) ou les classes (enseignant, assistant d'éducation, choix multiple), et envoie `student_id` / `child_ids` / `class_ids` à l'API (phase 67). Une fiche déjà rattachée à un compte est grisée. Le message de succès (mot de passe temporaire à transmettre une seule fois) est inchangé.
- Décision D-075 remise au format tableau de DECISIONS.md.
- Limite : non exécutable en CI (la liste des utilisateurs exige les fonctions Supabase, 501 en sandbox) ; seule l'ouverture de la page est couverte par les tests de pages. À vérifier en production avec un compte d'essai. Un aléa Gradle (dépendances Kotlin introuvables) a fait échouer le job Android une fois ; relancé, il est passé.
- Reste : essais sur appareils réels et avec identifiants externes ; confirmation par l'utilisateur de la connexion en production.

## Phase 69 — Parcours parent sur mobile (OAA de l'enfant)
- Test d'intégration sur émulateur : le parent de démonstration ouvre OAA, choisit son enfant parmi ceux de son compte et arrive sur l'écran de score. Il vérifie aussi par l'API que le parent a bien le droit de lire l'OAA de l'enfant (un 403 serait un défaut de droits ; seul un 404 est toléré).
- Défaut corrigé : l'élève de démonstration n'a pas encore de score OAA (404 « no OAA score yet »). L'écran mobile affichait l'erreur technique brute ; il explique maintenant (« Pas encore de score OAA : il apparaîtra après les premières notes », FR/EN).
- Limite : le cas « score présent » (affichage en échelle active avec seuils) n'est pas exercé par ce test car le jeu de démonstration n'a pas de score pour cet enfant ; il est couvert côté API et web (tests OAA). Deux aléas Gradle (téléchargement de dépendances) ont fait échouer des jobs Android ; relancés, ils sont passés.
- Reste : essais sur appareils réels et avec identifiants externes ; essai en production de la création d'un compte relié à une fiche ; confirmation par l'utilisateur de la connexion en production.

## Phase 70 — Messages d'erreur compréhensibles sur mobile
- Quatorze écrans mobiles affichaient une exception brute (« Exception: GET … failed (403) »). Nouveau composant commun `ErrorView` / `friendlyError` : 401 session expirée, 403 rubrique non ouverte au profil, 404 rien à afficher, 429 trop de demandes, 5xx service indisponible, perte de connexion sans copie enregistrée, autre erreur ; chaque message est bilingue FR/EN, annoncé comme zone dynamique aux lecteurs d'écran, et ne contient jamais le texte technique.
- Tests unitaires et widget (`test/error_view_test.dart`). L'écran OAA garde son message spécifique (score pas encore calculé).
- Limite : les messages d'échec d'actions (envoi d'un message, d'une séance, d'un justificatif) affichent encore le détail renvoyé par l'API (« Refusé : … ») : il est utile au personnel, à reprendre si vous préférez des phrases fixes.
- Reste : essais sur appareils réels et avec identifiants externes ; essai en production de la création d'un compte relié à une fiche ; confirmation par l'utilisateur de la connexion en production.

## Phase 71 — Formulaire accessible pour créer le compte d'un candidat accepté
- La page Visiteur n'utilise plus la boîte de dialogue du navigateur (`prompt`) : un formulaire en ligne (champ e-mail avec libellé, validation du type, boutons « Créer le compte » / « Annuler ») apparaît, pré-rempli avec l'e-mail du tuteur.
- Décision : les messages d'erreur du web ne sont pas réécrits globalement ; les pages ont déjà des phrases pour 403/409 et les détails de validation sont utiles (et testés).
- Limite : le chemin nominal de création n'est toujours pas exercé en CI (501 sans fonctions Supabase).
- Reste : essais sur appareils réels et identifiants externes ; essai en production de la création de compte ; confirmation par l'utilisateur de la connexion en production

## Phase 72 — Conversations à jour sur mobile sans quitter l'écran
- Les écrans « Messages » (liste) et « conversation » (mobile) se rafraîchissent en silence toutes les 8 s tant qu'ils sont ouverts (`LiveRefresh`) : un nouveau message apparaît sans revenir en arrière. L'affichage ne change que si les données ont changé ; hors ligne ou en cas de refus, ce qui est affiché reste en place. Le champ de saisie de la conversation est maintenant libéré à la fermeture.
- Ce n'est pas du Socket.IO : c'est de l'interrogation périodique (décision : pas de dépendance native supplémentaire non testable sur appareil ; les notifications push réveillent l'app).
- Limite : pas de test automatisé dédié à l'arrivée d'un message pendant l'écran ouvert (l'identité de l'utilisateur de démonstration mobile ne permet pas de poster en son nom depuis le test) ; les tests existants de messagerie couvrent la non-régression. Consommation réseau : une requête toutes les 8 s par écran ouvert.
- Reste : essais sur appareils réels et identifiants externes ; essai en production de la création de compte ; confirmation par l'utilisateur de la connexion en production

## Phase 73 — Casier numérique : écrans web et mobile (l'API existait sans interface)
- Nouvelle entrée de menu « Casier numérique » (`/locker`, groupe Communication, droits `locker:read` / `locker:write`) et nouvelle page web : choix de l'élève (ses enfants pour un parent), liste des documents avec leur date de fin de conservation, bouton « Ouvrir » (téléchargement authentifié, type limité à PDF/PNG/JPEG, sinon téléchargement simple), formulaire de dépôt pour le personnel autorisé (titre, type, conservation en jours, fichier ≤ 5 Mo). `/me/abilities` expose `locker_write`.
- Mobile : écran « Casier numérique » (liste par enfant, téléchargement dans les documents de l'app). Le dépôt de documents reste sur le web (tâche du personnel, fichiers volumineux) : à documenter dans les guides.
- Tests : parcours web (la direction dépose et ouvre un document ; l'élève n'a pas de formulaire de dépôt), accessibilité axe (`/locker`), accès root (toutes les routes sont ouvertes automatiquement), test unitaire et test d'intégration mobile pour l'élève.
- Limite : l'ouverture d'un document PDF dans un nouvel onglet n'est pas vérifiée visuellement ; l'enregistrement sur le téléphone n'est pas essayé sur appareil réel.
- Reste : essais sur appareils réels et identifiants externes ; essai en production de la création de compte

## Phase 74 — Sondages, événements et newsletter : écrans web et mobile (l'API existait sans interface)
- Web : la page « Actualités » devient « Actualités, sondages et événements ». Tout le monde (selon ses droits de lecture) lit les actualités, vote une seule fois aux sondages (puis voit son vote et les résultats) et lit les événements ; la direction publie, crée des sondages (2 à 10 choix, clôture facultative), ajoute des événements et envoie la newsletter. Les formulaires n'apparaissent que si `/me/abilities` indique `news_write` (nouveau).
- API : la liste des sondages renvoie `my_vote` (le choix déjà fait par la personne) ; un second vote reste refusé (409), un sondage clos aussi (400).
- Mobile : « Actualités » a trois onglets (Actualités, Sondages, Événements). Voter exige une connexion (pas de mise en file : un vote ne doit pas être rejoué plus tard). La publication reste sur le web.
- Tests : API (my_vote), parcours web (direction crée sondage et événement ; parent vote une fois, voit le résultat, n'a pas les formulaires), test d'intégration mobile (l'élève vote dans un sondage publié par la direction).
- Limite : la newsletter envoie à toute l'annuaire par l'adaptateur e-mail (sandbox par défaut) ; elle n'est pas essayée avec un vrai serveur SMTP. Pas de modification ni de suppression d'un sondage ou d'un événement (l'API ne l'offre pas).
- Reste : essais sur appareils réels et identifiants externes ; essai en production de la création de compte

## Phase 75 — Plans de frais de scolarité : écran de configuration (l'API existait sans interface)
- Un contrôle automatique des routes de l'API sans usage dans le web ou le mobile n'a trouvé que ce cas (hors `push-outbox`, outil de diagnostic). La page Paiements du personnel affiche maintenant la liste des plans de frais et, pour la comptabilité et la direction (`billing_write`, nouveau dans `/me/abilities`), un formulaire : niveau (suggestions tirées des classes), année scolaire, libellé, montant total dans la devise du pays, nombre d'échéances (1–36), première échéance. Sans plan pour le niveau et l'année, aucune facture n'est créée à l'inscription : un message le dit quand la liste est vide.
- Test : parcours web (le comptable crée un plan et le retrouve ; un parent ne voit ni le formulaire ni les plans).
- Limite : pas de modification ni de suppression d'un plan (l'API ne l'offre pas) ; création web uniquement (tâche de configuration, pas de mobile).
- Reste : essais sur appareils réels et identifiants externes ; essai en production de la création de compte

## Phase 76 — Parcours ressources et forums ; formulaires réservés aux enseignants
- Correction : la page Ressources affichait à tous (élèves, parents) les formulaires « Ajouter une ressource » et « Créer un forum » ; ils n'apparaissent plus que si `/me/abilities` indique `resources_write` (nouveau). L'API refusait déjà l'action (403) : seul l'affichage trompait.
- Test : parcours web (un enseignant ajoute une ressource et crée un forum ; un élève retrouve la ressource, n'a pas les formulaires et publie dans le forum).
- Reste : essais sur appareils réels et identifiants externes ; essai en production de la création de compte

## Phase 77 — Parcours web du suivi GPS parent (consentement)
- Test de bout en bout : sans consentement la position de l'enfant n'est pas conservée et le parent ne voit « Aucune position visible » ; le parent autorise (tous les jours, toute la journée, pour ne pas dépendre de l'horloge) ; le téléphone de l'enfant envoie une position (stockée) ; le parent la voit ; il révoque, l'historique est purgé et plus rien n'est visible.
- Limite : la carte OpenStreetMap n'est pas chargée en CI (pas de réseau) ; le suivi en arrière-plan réel n'est testable que sur appareil.
- Reste : essais sur appareils réels et identifiants externes ; essai en production de la création de compte

## Phase 78 — Génération de l'emploi du temps depuis le web (l'API existait sans bouton)
- Constat : `POST /schedules/generate` n'était appelé par aucun écran. La page Emploi du temps propose maintenant, à qui a `schedule_write` (administration de l’établissement ; la direction valide et publie), un formulaire (année scolaire, créneaux par jour) et le bouton « Générer l'emploi du temps ». Le résultat dit combien de créneaux sont placés et, si les contraintes sont trop serrées, combien de cours n'ont pas pu l'être ; s'il n'y a aucune matière par classe, le message explique quoi configurer. Le brouillon se valide puis se publie avec les boutons existants.
- Test : parcours web sur le collège (l’administrateur génère, la direction valide et publie ; un élève n'a ni formulaire ni boutons de validation).
- Limite : le placement manuel d'un créneau (création) n'a pas d'écran : on déplace les créneaux générés par glisser-déposer ; web uniquement (administration lourde, comme prévu au cahier des charges).
- Reste : essais sur appareils réels et identifiants externes ; essai en production de la création de compte
- Correction liée (suivi GPS) : après « J'autorise » ou « Révoquer », le message de confirmation n'est plus écrasé par le message « aucun consentement actif » du rafraîchissement (test instable révélé par la CI).
- Correction liée (emploi du temps) : les boutons « Valider » et « Publier » et le glisser-déposer s'affichaient aussi aux élèves et parents (la liste des classes leur est lisible) ; ils dépendent maintenant des droits `schedule_write` / `schedule_validate` de `/me/abilities`. L'API refusait déjà ces actions.

## Phase 79 — Parcours web des stages (orientation)
- Test de bout en bout : l'élève demande un stage (il ne peut pas se l'approuver), la direction le valide, l'élève le démarre et remet son rapport, la direction le clôture. Aucun défaut applicatif trouvé : la page est déjà adaptée au rôle.
- Point à surveiller : un test API existant (`phase23`, relance des prêts en retard) a répondu une fois 500 au lieu de 403 pour un élève, puis est passé à la relance, sans lien avec cette phase. À creuser si cela se reproduit (réponse non-HTTP lors de l'autorisation, ou course avec la relance planifiée).
- Reste : essais sur appareils réels et identifiants externes ; essai en production de la création de compte

## Phase 80 — Assistant pédagogique adapté au rôle
- Correction : la page proposait les six outils à tout le monde (le tuteur à l'enseignant, la génération de QCM et l'aide à la correction à l'élève ; l'API refusait). Les outils dépendent maintenant de `ai_use` / `ai_tutor` (nouveaux dans `/me/abilities`) : un élève n'a que le tuteur, le personnel n'a pas le tuteur. Le champ « Classe (id) », où il fallait coller un identifiant, devient une liste des classes.
- Test : parcours web (l'enseignant génère un QCM puis l'enregistre en brouillon ; l'élève n'a que le tuteur et obtient une réponse). L'assistant fonctionne en mode simulé tant qu'aucun modèle n'est branché (voir docs/INTEGRATIONS.md).
- Reste : essais sur appareils réels et identifiants externes ; essai en production de la création de compte

## Phase 81 — Parcours web des transmissions aux ministères
- Correction : « Valider » et « Envoyer » s'affichaient à qui peut seulement préparer (l'administrateur) ; l'API refusait. Ils dépendent de `ministry_send` (nouveau dans `/me/abilities`) : l'administrateur prépare, la direction valide et envoie (séparation des tâches du cahier des charges 6.18).
- Test : parcours web en bac à sable (l'administrateur prépare ; il n'a pas le bouton de validation ; la direction valide avec l'empreinte puis envoie ; le journal des échanges est visible).
- Limite : aucune API de ministère réelle n'est branchée (mode bac à sable) ; la création d'un compte d'inspecteur demande toujours l'identifiant de l'utilisateur (voir Reste).
- Reste : choisir l'inspecteur dans une liste plutôt que coller un identifiant ; essais sur appareils réels et identifiants externes ; essai en production de la création de compte

Phase 81 – correctif API : `MinistryService.list/get` (donc aperçu) acceptent `ministry:send` en plus de `ministry:prepare` ; la direction (qui n'avait que `send`) ne pouvait ni lister ni ouvrir les transmissions à valider. Préparer reste réservé à `ministry:prepare`.

## Phase 82 – page 3D/AR : formulaire d'ajout réservé à `xr:write`
Le formulaire « Ajouter un contenu » s'affichait à tous les rôles (élèves compris, l'API refusant ensuite). Il dépend maintenant de `abilities.xr_write`. Parcours web enseignant/élève ajouté.

## Phase 83 – page Compétences / UE : écriture réservée à `grades:write`
Création de compétences et d'UE, évaluation par niveau et saisie des notes d'UE s'affichaient aussi pour l'étudiant et le parent ; ils ne voient plus que la lecture. Audit des autres pages : marketplace (installer = admin, revue = racine) et risque (`predictive:read`) étaient déjà cohérentes avec l'API.

## Phase 84 – bilan de l'audit des contrôles d'écriture par rôle (web)
Pages vérifiées sans anomalie restante : `/play` (élève : jouer seulement ; la gestion est sur `/play/manage`, réservée par la navigation), `/orientation` (état `staff`), `/risk` et `/marketplace` (alignées sur `predictive:read` / `marketplace:install`), `/administration` (visible seulement avec `audit:read`, `grading:configure` ou `modules:manage`, que seuls les administrateurs détiennent), pages `/school/*` (composant `ResourcePage` avec `writeRight`). Corrigées pendant l'audit : ministère (81), 3D/AR (82), compétences/UE (83). Limite : l'audit repose sur la lecture du code et sur les parcours e2e ; une revue manuelle en production reste utile.

## Phase 85 – ministère : choix de l'inspecteur dans la liste des comptes
Le formulaire « Créer un compte d'inspecteur » propose les comptes de l'école (liste déroulante, nom pré-rempli avec l'e-mail). Si l'annuaire est vide ou indisponible (sandbox sans fournisseur d'identité), le champ d'identifiant (UUID) reste en repli. Limite : le chemin avec liste réelle n'est vérifiable qu'en production (la CI n'a pas de comptes).

## Phase 86 – mobile : les contrôles de paiement exigent `billing:pay`
L'écran Paiements du mobile affichait choix du mode, téléphone Mobile Money et « Payer le solde » à tout rôle qui l'ouvre (comptable compris). Ils dépendent maintenant de `abilities.billing_pay` (nouveau champ de `/me/abilities`). Test d'intégration Android : la direction (lecture seule des finances) n'a pas ces contrôles. Limite : le cas parent avec boutons visibles n'est pas couvert par un test d'intégration (pas de facture garantie dans la démo mobile).

Phase 86 – correctif de test : `phase21.e2e` (bibliothèque) utilisait des dates figées (`due_on: 2026-12-20`) alors que `loaned_on` vaut « aujourd'hui » par défaut : le test est devenu faux dès le 21/12/2026 (400 « due_on before loaned_on »). Dates désormais relatives à la date du jour. À surveiller : les autres tests à dates codées en dur (menus/conseil de classe, non dépendants de la date du jour à ce jour) ; l'« erreur 500 » intermittente notée en phase 79 relevait probablement du même type de fragilité.

## Phase 87 – parcours web des actualités : date d'événement relative
L'événement créé par le parcours avait une date figée (20/06/2027) ; il est maintenant daté à J+90 pour ne pas devenir faux avec le temps.

## Phase 88 – mobile : stages selon le rôle
L'écran Orientation du mobile proposait le formulaire « Demander un stage » et les actions élève (Démarrer, Rapport) à tous, et n'offrait aucune action à la direction. Nouveaux droits `/me/abilities` : `internships_request`, `internships_manage`. Élève/parent : demander, démarrer, remettre le rapport. Direction/enseignants habilités : Valider/Refuser (demande) et Clôturer/Renvoyer (rapport), comme sur le web. Test Android : la direction n'a pas le formulaire. Limite : les boutons de décision ne sont pas couverts par un test d'intégration mobile (pas de stage demandé garanti dans la démo) ; vérification manuelle recommandée.

## Phase 89 – bilan de l'audit des écrans mobiles par rôle
Corrigés : paiement (86) et stages (88). Vérifiés cohérents, sans changement : pointage par badge (entrée de menu réservée au personnel), apprentissage en ligne (`nav.has('lms:learn')` pour passer un examen), vie scolaire (`widget.write`), formations et site public (menu `applications:manage`), casier, actualités/sondages. Non revu en détail : messagerie (règles « qui peut écrire à qui » appliquées côté API). Limite : lecture du code et tests d'intégration Android ; pas d'essai sur appareil réel.

## Phase 90 – messagerie : la liste des destinataires respecte « qui peut écrire à qui »
Le sélecteur de destinataires (web et mobile) listait tout l'annuaire ; un élève ou un parent pouvait choisir quelqu'un et recevoir « Refusé » seulement à l'envoi. `GET /directory?writable=1` ne renvoie que les personnes autorisées par la même règle que la création de fil (`canMessage`) ; sans paramètre l'annuaire reste complet (les autres usages sont inchangés). Test API ajouté. Limite : l'API garde le contrôle final à l'envoi ; le compte racine, absent de l'annuaire, voit la liste complète.

## Phase 91 – données de démonstration : facture ouverte et demande de stage
Le seed démo crée, pour chaque élève ayant un parent, une facture ouverte (150 000 XAF, échéance J+30) et, pour le premier élève de la première classe hors primaire, une demande de stage « requested ». Deux tests Android couvrent enfin : le bouton « Payer le solde » chez le parent et « Valider / Refuser » chez la direction. Limite : le seed ne s'applique qu'aux nouvelles bases ; la production (déjà semée) ne reçoit pas ces lignes sans re-seed ; la CI recrée la base à chaque exécution.

## Phase 93 — Site public éditable sans JSON, aperçu, domaines personnalisés, accès root
Fait : éditeur par formulaires + aperçu (page, ordinateur/tablette/téléphone) + lien direct vers le site ; carte de contact géolocalisée ; blocs placés ; pages publiques animées (reduced-motion respecté) ; middleware domaines personnalisés + CORS ; droits root sans école ; tests API et e2e web.
Reste (utilisateur) : DNS CNAME et Custom Domain Render pour elite.dedemain.com.

## Phase 94 — Droits du root à l'écran
Fait : /me/navigation donne au root tous les droits (dont tenants:manage) + is_root ; has() web ; test API. Reste : rien.


## Phase 95 — Contenu d'exemple, site trilingue, accueil animé
Fait : exemple FR/EN/AR (seed + bouton), éditeur multilingue avec traduction auto, détection de langue, tuiles d'accueil animées. Limite : arabe partiel hors site public (repli anglais).

## Phase 96 — Pages publiques pré-remplies, niveaux/actualités/inscription/visite redessinés, bandeaux d'accueil
Fait : exemple par défaut pour toutes les écoles (lecture publique), nouvel onglet éditeur, design et effets. Reste : rien.

## Phase 97 — Page pays redessinée (bandeau animé, statistiques, cartes d'écoles par type)


## Phase 98 — Accueil (chiffres clés, étapes, fonctionnalités, appel à l'action) et connexion (fond animé, arguments en cascade, arabe)


## Phase 99 — Finitions des écrans internes
- **Fait** : titres soulignés animés, entrée en fondu des sections, tuiles de chiffres clés (liseré, pastille, dégradé, survol), cartes de raccourcis (icône qui s'active), tableaux (survol, lignes alternées, en-tête collant), menu latéral (survol, repère de page active, RTL), champs et boutons (focus, survol). Respecte `prefers-reduced-motion`.
- **Page de choix d'école** : couverte par la page pays `/pays/[iso]` (phase 97) ; aucun autre écran de choix distinct n'existe.
- **Limites** : changement purement visuel (CSS), aucun sélecteur de test modifié ; non vérifié visuellement sur appareil réel ; les écrans internes restent en anglais en repli pour l'arabe.

## Phase 100 — Visite virtuelle réelle, préférences du site, mode jour/nuit
- **Visite virtuelle** : chaque lieu peut être une photo 360° (envoyée depuis l'appareil, réduite côté navigateur, ou lien https), une vidéo (YouTube, Vimeo ou .mp4 en lien https) ou un lien vers une visite 360° existante (Kuula, Matterport, Momento360 intégrés ; autres liens ouverts dans un nouvel onglet). L'API n'accepte que des liens https (ou une image envoyée) et refuse `javascript:`.
- **Préférences du site public** (onglet « Préférences du site ») : couleur principale, mode par défaut, police, forme des coins, affichage du bouton jour/nuit.
- **Mode jour/nuit** : bouton sur le site de chaque école et sur la page d'accueil ; choix gardé sur l'appareil.
- **Limites** : les vidéos ne sont pas hébergées par l'application (liens seulement, pas de téléversement de fichier vidéo) ; la CSP n'autorise que les lecteurs listés ; la photo 360° téléversée est limitée à ~380 Ko ; l'aperçu panoramique reste un défilement horizontal, pas un visionneur sphérique ; non testé sur appareil réel.

## Phase 101 — Photos et vidéos envoyées depuis l'appareil, 360° automatique
- **Envoi de fichiers** : chaque lieu de la visite accepte une photo ou une vidéo de n'importe quel format image/vidéo (SVG exclu), envoyée depuis l'appareil avec barre de progression (`POST /visitor/site/media`, `GET /public/:école/media/:fichier` avec lecture par plages pour les vidéos).
- **360° automatique** : une image ou une vidéo de proportions 2:1 est reconnue comme équirectangulaire et affichée sur une sphère (glisser/flèches, VR si disponible) ; sinon affichage normal. Réglage manuel possible (automatique / toujours 360° / normal).
- **Liens** : toute page https peut être affichée dans la visite (cadre isolé + lien « nouvel onglet »), les fichiers image/vidéo directs sont reconnus, YouTube/Vimeo sont convertis en lecteurs.
- **Stockage durable** : nouveau mode `STORAGE_MODE=db` (fichiers dans PostgreSQL) car le disque de Render est effacé à chaque déploiement ; S3/MinIO reste disponible en mode `live`.
- **Limites honnêtes** : taille maximale par fichier réglable (`SITE_MEDIA_MAX`, 80 Mo par défaut) car le fichier transite en mémoire sur l'API — une limite « infinie » ferait tomber le serveur ; pour de longues vidéos, utiliser un lien (YouTube/Vimeo) ou brancher S3/MinIO ; pas de transcodage (le navigateur doit savoir lire le format : MP4/H.264 et WebM sont sûrs, certains .mov/.mkv/.avi ne se liront pas partout) ; la base Supabase gratuite est limitée en volume (500 Mo).

## Phase 102 — Préparation à la production
- **Fait** : `GET /health/ready` (vérifie la base, testé), script de test de sauvegarde/restauration `infra/backup/backup-restore-test.sh`, plan complet `docs/PLAN_MISE_EN_PRODUCTION.md` (hébergement, services à brancher, sauvegardes, surveillance, conformité, checklist d'ouverture, déploiement progressif).
- **Reste à votre charge** : passage aux plans payants, identifiants des services externes, Health Check Path dans Render (`/health/ready`, aucun outil ne me permet de le régler), juriste, test d'intrusion, essais sur appareils réels.
