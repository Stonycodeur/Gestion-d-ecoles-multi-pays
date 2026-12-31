# Plan de mise en production — ÉcoleManager Pro

État de départ : démonstration en ligne (Render offre gratuite + Supabase gratuit, adaptateurs simulés). Ce document dit **quoi faire, dans quel ordre, et qui le fait**. Les coûts sont des ordres de grandeur à vérifier sur les sites des fournisseurs.

## 0. Ce qui est déjà prêt dans le code
Cloisonnement par école, droits, audit, limiteurs de débit, en-têtes de sécurité, adaptateurs réel/simulé pour chaque service externe, `GET /health` et **`GET /health/ready`** (répond 200 seulement si la base répond), script de test de sauvegarde `infra/backup/backup-restore-test.sh`, métriques Prometheus et Sentry activables par variables, garde-fou de production (`core/production-config.ts`) qui **refuse de démarrer** avec des services simulés tant que `ALLOW_SANDBOX_ADAPTERS=1` n'est pas posé.

## 1. Hébergement (vous — facturation)
| Élément | Aujourd'hui | À faire | Ordre de grandeur |
|---|---|---|---|
| API Render | offre gratuite, 1 instance, s'endort | passer au plan **Starter** au minimum (toujours allumée) ; **Standard** si GPS temps réel / vidéos | ~7 à ~25 USD/mois |
| Web Render | gratuite | plan Starter | ~7 USD/mois |
| Base Supabase | gratuite (500 Mo, pas de sauvegarde garantie) | plan **Pro** (sauvegardes quotidiennes, plus de volume) | ~25 USD/mois |
| Domaine | `onrender.com` | acheter un domaine, CNAME vers le web, l'ajouter dans Render « Custom Domains » | variable |

Dans Render → API → Settings : **Health Check Path = `/health/ready`**. Après le passage payant, ajoutez une 2ᵉ instance seulement si nécessaire (le limiteur de débit est alors partagé via `REDIS_URL`, à fournir).

## 2. Services externes à brancher (identifiants à fournir)
Pour chacun : mettre la variable `*_MODE=live` et les clés (voir `docs/INTEGRATIONS.md`), tester en bac à sable du fournisseur, puis retirer `ALLOW_SANDBOX_ADAPTERS`.
1. **Paiements** : Stripe (carte), Airtel Money et Moov Money (contrat marchand Gabon, clés + secret de webhook). *Bloquant pour encaisser les frais.*
2. **Notifications** : Firebase (projet, compte de service, `google-services.json`/`GoogleService-Info.plist`), Apple APNs (clé .p8), SMS (Twilio ou passerelle locale), e-mail (SMTP).
3. **IA générative / traduction** : une clé de modèle de langage ; activer le module assistant pédagogique pour l'école.
4. **Ministères** : accès et formats fournis par chaque ministère ; en attendant, mode bac à sable + export CSV/XML manuel.
5. **Stockage de fichiers** : `STORAGE_MODE=db` suffit pour un pilote ; pour de gros volumes de vidéos, S3/MinIO (`live`).
6. **Cartes** : clé de l'API cartographique si vous voulez autre chose que OpenStreetMap.

## 3. Sauvegardes et reprise
1. Activer les sauvegardes quotidiennes Supabase (plan Pro) et noter la durée de rétention.
2. Chaque mois : `infra/backup/backup-restore-test.sh` (base source en lecture, restauration dans une base jetable) et archiver le résultat « OK ».
3. Écrire qui fait quoi en cas de panne (voir §6).

## 4. Surveillance
- **Sentry** : créer un projet, renseigner `SENTRY_DSN` (API et web), recevoir les alertes par e-mail.
- **Disponibilité** : un moniteur externe (UptimeRobot ou équivalent) sur `/health/ready` de l'API et sur la page d'accueil du web, alerte e-mail/SMS.
- **Prometheus/Grafana** (optionnel) : définir `METRICS_TOKEN` et brancher `infra/prometheus.yml` ; règles d'alerte déjà dans `infra/alerts.yml`.

## 5. Sécurité et conformité
- Supabase → Authentication : activer « Leaked password protection » ; garder l'inscription publique désactivée.
- Mettre à jour `SUPABASE_*`/secrets par rotation avant l'ouverture ; aucun secret dans le dépôt (contrôlé par la CI).
- **Faire relire par un juriste gabonais** : politique de confidentialité, conditions d'utilisation, consentements GPS et mineurs (modèles dans `store/` et l'espace public), déclaration auprès de l'autorité de protection des données (APDPVP).
- Commander un **test d'intrusion externe** avant l'ouverture publique, surtout paiements et GPS.

## 6. Essais avant ouverture (checklist)
- [ ] Charge : `infra/loadtest` contre l'environnement payant, objectif p95 < 200 ms ; consigner le résultat dans `docs/PERFORMANCE.md`.
- [ ] Appareils réels : installation Android et iPhone, notification push reçue, GPS en arrière-plan 30 s avec écran verrouillé, consentement révoqué → arrêt du suivi.
- [ ] Paiement réel de faible montant avec chaque moyen, reçu PDF, rejeu du webhook (aucun doublon).
- [ ] Restauration de sauvegarde réussie (script §3).
- [ ] Un faux élève complet : inscription → notes → bulletin → absence → message → paiement → suppression de compte.
- [ ] Comptes de chaque rôle vérifiés par l'école pilote (directeur, enseignant, parent, élève, comptable).
- [ ] Relecture des textes d'exemple du site public et de l'arabe (écrans internes encore en anglais pour l'arabe).
- [ ] Publication stores : `docs/PUBLICATION_STORES.md` (comptes, signature, captures, déclarations de confidentialité).

## 7. Déploiement progressif recommandé
1. **Pilote** : une école, 1 à 2 classes, sans paiement en ligne (espèces/virement), 2 à 4 semaines.
2. Ajout des paiements réels et des notifications, puis du GPS avec consentements.
3. Ouverture aux autres classes puis aux autres écoles, un tenant à la fois.

## 8. Limites connues (honnêtes)
Aucun test avec de vrais utilisateurs ni appareils n'a été fait par moi ; l'accès réseau de mon environnement est bloqué, donc la production n'a pas été testée de bout en bout depuis ici ; la traduction automatique reste simulée sans clé ; la taille des fichiers envoyés est limitée (`SITE_MEDIA_MAX`).
