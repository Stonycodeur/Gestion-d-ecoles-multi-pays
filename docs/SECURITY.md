# Sécurité — mesures et risques résiduels

## Mesures en place (cahier 11.1)
- TLS et HSTS (production), JWT courts, OIDC avec algorithmes asymétriques uniquement, RBAC + ABAC, RLS forcé par établissement, journal d'audit non modifiable, Super-Admin racine immuable.
- En-têtes de sécurité, CORS strict (jamais `*`), limites de débit (Redis partagé), taille de corps limitée, **corps compressés refusés (415)**, validation des entrées.
- **Appels sortants (webhooks, connecteurs ministères)** : HTTPS obligatoire, adresses résolues vérifiées (aucune adresse privée, loopback ou métadonnées cloud), redirections désactivées (`core/ssrf.ts`). Limite connue : la résolution DNS est faite juste avant l'appel (fenêtre de « DNS rebinding » très courte, non éliminée).
- **Démarrage en production refusé** si la configuration est dangereuse (`core/production-config.ts`) : authentification sandbox, clés absentes ou de mauvaise taille, CORS ouvert ou non HTTPS, webhooks vers réseau privé, adaptateurs simulés (sauf `ALLOW_SANDBOX_ADAPTERS=1` pour une démo ou un pré-production).
- Images Docker non root, pods Kubernetes restreints, politiques réseau.
- CI : recherche de secrets et de fichiers de signature suivis par git, audit des dépendances de production (`infra/security/audit-gate.mjs`).

## Dépendances
Audit des dépendances de production propre (aucun avis connu) depuis la migration vers NestJS 12 et Next.js 16. Le job CI `security` échoue sur tout avis « high » ou « critical » ; la liste d'exceptions de `infra/security/audit-gate.mjs` est vide. NestJS 12 est publié en modules ES : l'API compilée en CommonJS le charge par `require` (Node ≥ 22.12 requis, images Docker en Node 22) et Jest transforme ces modules via Babel (`apps/api/package.json`).

## Signaler une faille
Écrire au responsable de la sécurité de l'établissement exploitant ; ne pas publier la faille avant correction.

## Dépendances : ws (GHSA-37g9-w4hg-h9qr)
`ws` < 8.23.0 est exposé à un déni de service par mémoire (pongs automatiques non bornés). La version est forcée à `^8.23.0` pour toutes les dépendances transitives (socket.io, engine.io) via `overrides` dans le `package.json` racine ; la porte d'audit (`infra/security/audit-gate.mjs`) ne contient aucune exception.

## Audit et tests d'intrusion (phase 38)

Tests automatisés rejoués à chaque push (`apps/api/src/pentest.e2e.spec.ts`, `apps/web/e2e/security-headers.spec.ts`) :

- **Jetons** : jeton sans signature (`alg: none`), signé avec une mauvaise clé, expiré, altéré (rôle root injecté), autre algorithme, schéma `Basic` : tous refusés (401). Le mode sandbox ne produit jamais de jeton root.
- **Cloisonnement des établissements** : l'en-tête `X-Tenant`, l'identifiant d'un objet d'un autre établissement et les slugs hostiles (injection SQL, `../`, octet nul, 300 caractères) n'atteignent jamais les données d'un autre établissement ni la base.
- **Élévation de privilèges** : `X-View-As`, `X-View-Role`, champs `roles`/`is_root` glissés dans le corps, création d'établissement et administration de la plateforme par un compte d'établissement : refusés.
- **Surface anonyme figée** : toute route qui répond sans jeton doit figurer dans la liste attendue (site public, santé, webhooks signés, annuaire, configuration d'authentification, documentation de l'API publique). Une nouvelle route publique non déclarée fait échouer la CI.
- **Fuzzing de toutes les routes** (administrateur d'établissement, élève, root, anonyme) avec chaînes d'injection SQL, types invalides, valeurs géantes, pollution de prototype : aucune réponse 5xx (hors 501 « module non installé »), aucun détail interne (trace, nom de table, chemin) dans les erreurs.
- **CORS** : seule l'origine configurée est répondue.
- **Web** : en-têtes `Content-Security-Policy` (pas de `*`, pas d'objets, cadrage limité à la même origine pour l’aperçu admin), `X-Frame-Options: SAMEORIGIN`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS sur toutes les pages ; test qu'aucune violation de la politique ne casse la connexion, le site public ou les pages de l'établissement.

Défauts trouvés et corrigés pendant cet audit :

1. Le site web n'envoyait aucun en-tête de sécurité (ni anti-cadrage ni politique de contenu) : ajoutés (`apps/web/next.config.mjs`).
2. Les pièces jointes étaient servies avec le type déclaré par l'utilisateur : un fichier `text/html` ou SVG pouvait devenir un contenu actif. Désormais liste blanche de types, sinon `application/octet-stream`, téléchargement forcé, nom de fichier assaini (`core/safe-download.ts`) ; le client web force le type PDF avant d'ouvrir un blob (un blob partage l'origine de l'application).
3. La liste des cours en ligne échouait (500) pour le personnel et la direction : paramètre SQL non référencé (`lms.service.ts`), trouvé par le fuzzing.
4. Android : sauvegarde automatique des données de l'application désactivée (données de mineurs : notes, absences, position).

Limites : aucun test d'intrusion n'a été lancé contre la production elle-même (l'environnement de travail n'y a pas accès) ; les tests visent une instance complète avec une vraie base. Un test d'intrusion par un tiers indépendant reste recommandé avant l'ouverture à des établissements réels, comme pour tout système traitant des données de mineurs.

### Contrôle d'accès route par route (phase 39)
- `rbac-coverage.e2e.spec.ts` : toute permission déclarée par `@RequirePermission` existe dans le catalogue RBAC (une faute de frappe ne peut plus verrouiller ou ouvrir une route sans bruit).
- Sonde du moindre privilège (`pentest.e2e.spec.ts`) : un compte visiteur (`public:read` seulement) appelle **toutes** les routes ; seules les données de son propre compte et les listes de référence publiques répondent. Les contrôles faits dans les services (par exemple `can(principal, 'diplomas:manage')`) sont ainsi vérifiés sans exception. Défaut trouvé et corrigé : la liste des quiz montrait les brouillons à tout compte connecté.

