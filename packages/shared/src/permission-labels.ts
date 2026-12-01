/** Human labels for permission codes and their groups, French and English. The code stays the technical key; screens show the label in the language chosen. */
export type LabelLang = 'fr' | 'en';

export const PERMISSION_GROUPS: Record<string, { fr: string; en: string }> = {
  absences: { fr: 'Absences', en: 'Absences' }, admins: { fr: 'Administrateurs', en: 'Administrators' }, ai: { fr: 'Intelligence artificielle', en: 'Artificial intelligence' },
  api: { fr: 'API publique', en: 'Public API' }, applications: { fr: 'Candidatures et inscriptions', en: 'Applications and enrolment' }, audit: { fr: 'Journal d’audit', en: 'Audit log' },
  billing: { fr: 'Paiements et facturation', en: 'Payments and billing' }, contracts: { fr: 'Contrats du personnel', en: 'Staff contracts' }, directory: { fr: 'Annuaire public', en: 'Public directory' },
  exam: { fr: 'Examens', en: 'Exams' }, forums: { fr: 'Forums', en: 'Forums' }, games: { fr: 'Jeux éducatifs', en: 'Educational games' }, gps: { fr: 'Suivi GPS', en: 'GPS tracking' },
  grades: { fr: 'Notes', en: 'Grades' }, grading: { fr: 'Système de notation', en: 'Grading system' }, inspectors: { fr: 'Inspecteurs', en: 'Inspectors' },
  internships: { fr: 'Stages', en: 'Internships' }, lessons: { fr: 'Cahier de textes', en: 'Lesson log' }, locker: { fr: 'Casier numérique', en: 'Digital locker' },
  marketplace: { fr: 'Marketplace de modules', en: 'Module marketplace' }, messages: { fr: 'Messagerie', en: 'Messaging' }, ministry: { fr: 'Ministères', en: 'Ministries' },
  modules: { fr: 'Modules', en: 'Modules' }, news: { fr: 'Actualités', en: 'News' }, notify: { fr: 'Notifications', en: 'Notifications' }, oaa: { fr: 'Score OAA', en: 'OAA score' },
  orientation: { fr: 'Orientation', en: 'Guidance' }, predictive: { fr: 'IA prédictive', en: 'Predictive AI' }, public: { fr: 'Site public', en: 'Public site' },
  resources: { fr: 'Ressources pédagogiques', en: 'Learning resources' }, schedule: { fr: 'Emploi du temps', en: 'Timetable' }, school: { fr: 'Établissement', en: 'School' },
  site: { fr: 'Site vitrine', en: 'School website' }, staff: { fr: 'Personnel', en: 'Staff' }, students: { fr: 'Élèves et étudiants', en: 'Students' },
  tenants: { fr: 'Établissements (plateforme)', en: 'Schools (platform)' }, users: { fr: 'Utilisateurs', en: 'Users' }, xr: { fr: 'Réalité virtuelle et augmentée', en: 'Virtual and augmented reality' },
  discipline: { fr: 'Discipline et sanctions', en: 'Discipline and sanctions' }, council: { fr: 'Conseil de classe', en: 'Class council' }, canteen: { fr: 'Cantine', en: 'Canteen' },
  transport: { fr: 'Transport scolaire', en: 'School transport' }, library: { fr: 'Bibliothèque', en: 'Library' }, infirmary: { fr: 'Infirmerie', en: 'Infirmary' }, lms: { fr: 'Cours en ligne et évaluations', en: 'Online courses and assessments' },
  branding: { fr: 'Marque et règles de l’école', en: 'School brand and rules' }, diplomas: { fr: 'Diplômes et attestations', en: 'Diplomas and certificates' }, badges: { fr: 'Badges de pointage', en: 'Attendance badges' }, country: { fr: 'Pays', en: 'Country' }, roles: { fr: 'Rôles et permissions', en: 'Roles and permissions' },
};

const ACTIONS: Record<string, { fr: string; en: string }> = {
  read: { fr: 'Consulter', en: 'View' }, write: { fr: 'Créer et modifier', en: 'Create and edit' }, manage: { fr: 'Gérer', en: 'Manage' }, configure: { fr: 'Configurer', en: 'Configure' },
  create: { fr: 'Créer', en: 'Create' }, send: { fr: 'Envoyer', en: 'Send' }, validate: { fr: 'Valider', en: 'Validate' }, use: { fr: 'Utiliser', en: 'Use' },
};

/** Codes whose label is not just "action + group". */
const SPECIAL: Record<string, { fr: string; en: string }> = {
  'diplomas:read': { fr: 'Consulter ses diplômes et attestations', en: 'View own diplomas and certificates' }, 'diplomas:manage': { fr: 'Délivrer et annuler des diplômes et attestations', en: 'Issue and cancel diplomas and certificates' },
  'lms:learn': { fr: 'Suivre les cours, rendre les devoirs, passer les examens en ligne', en: 'Follow courses, hand in homework, take online exams' },
  'absences:justify': { fr: 'Justifier une absence', en: 'Justify an absence' }, 'admins:create': { fr: 'Créer d’autres administrateurs', en: 'Create other administrators' },
  'ai:tutor': { fr: 'Utiliser le tuteur IA (élève)', en: 'Use the AI tutor (student)' }, 'ai:use': { fr: 'Utiliser l’assistant pédagogique IA', en: 'Use the AI teaching assistant' },
  'ai:configure': { fr: 'Configurer l’IA de l’école', en: 'Configure the school AI' }, 'api:manage': { fr: 'Gérer les clés et webhooks de l’API', en: 'Manage API keys and webhooks' },
  'applications:manage': { fr: 'Traiter les candidatures et inscriptions en ligne', en: 'Process online applications' }, 'audit:read': { fr: 'Consulter le journal d’audit', en: 'View the audit log' },
  'billing:pay': { fr: 'Payer les frais de scolarité', en: 'Pay school fees' }, 'billing:read': { fr: 'Consulter les factures et paiements', en: 'View invoices and payments' },
  'billing:write': { fr: 'Facturer, encaisser et rembourser', en: 'Invoice, collect and refund' }, 'contracts:write': { fr: 'Gérer les contrats du personnel', en: 'Manage staff contracts' },
  'directory:manage': { fr: 'Gérer la fiche publique de l’école', en: 'Manage the public school listing' }, 'exam:read': { fr: 'Consulter les examens et résultats', en: 'View exams and results' },
  'exam:write': { fr: 'Organiser les examens', en: 'Organise exams' }, 'forums:post': { fr: 'Publier dans les forums', en: 'Post in forums' },
  'games:challenge': { fr: 'Lancer des défis', en: 'Launch challenges' }, 'games:create': { fr: 'Créer des jeux et quiz', en: 'Create games and quizzes' }, 'games:play': { fr: 'Jouer et passer les quiz', en: 'Play and take quizzes' },
  'games:read': { fr: 'Consulter les jeux et classements', en: 'View games and rankings' }, 'gps:configure': { fr: 'Configurer le suivi GPS (zones, durée)', en: 'Configure GPS tracking (zones, retention)' },
  'gps:consent': { fr: 'Donner ou retirer le consentement GPS', en: 'Give or withdraw GPS consent' }, 'gps:read': { fr: 'Voir la position de son enfant', en: 'See the child’s position' },
  'gps:report': { fr: 'Envoyer sa position (élève)', en: 'Send own position (student)' }, 'grades:read': { fr: 'Consulter les notes et bulletins', en: 'View grades and report cards' },
  'grades:write': { fr: 'Saisir les notes', en: 'Enter grades' }, 'grading:configure': { fr: 'Configurer le barème de notation', en: 'Configure the grading scale' },
  'inspectors:manage': { fr: 'Gérer les comptes d’inspecteurs', en: 'Manage inspector accounts' }, 'internships:manage': { fr: 'Gérer les stages', en: 'Manage internships' },
  'internships:read': { fr: 'Consulter les stages', en: 'View internships' }, 'internships:request': { fr: 'Demander un stage', en: 'Request an internship' },
  'lessons:read': { fr: 'Consulter le cahier de textes', en: 'View the lesson log' }, 'lessons:visa': { fr: 'Viser le cahier de textes', en: 'Countersign the lesson log' },
  'lessons:write': { fr: 'Remplir le cahier de textes', en: 'Fill in the lesson log' }, 'locker:read': { fr: 'Consulter le casier numérique', en: 'View the digital locker' },
  'locker:write': { fr: 'Déposer des documents officiels', en: 'File official documents' }, 'marketplace:install': { fr: 'Installer des modules', en: 'Install modules' },
  'marketplace:submit': { fr: 'Soumettre un module tiers', en: 'Submit a third-party module' }, 'messages:all': { fr: 'Écrire à tout le monde', en: 'Write to anyone' },
  'messages:scoped': { fr: 'Écrire selon les règles de messagerie', en: 'Write within the messaging rules' }, 'ministry:prepare': { fr: 'Préparer les envois aux ministères', en: 'Prepare ministry submissions' },
  'ministry:send': { fr: 'Transmettre aux ministères', en: 'Send to ministries' }, 'modules:manage': { fr: 'Activer ou désactiver des modules', en: 'Enable or disable modules' },
  'news:read': { fr: 'Lire les actualités', en: 'Read the news' }, 'news:write': { fr: 'Publier des actualités et sondages', en: 'Publish news and polls' },
  'notify:send': { fr: 'Envoyer des notifications', en: 'Send notifications' }, 'oaa:configure': { fr: 'Configurer le score OAA', en: 'Configure the OAA score' },
  'oaa:read': { fr: 'Consulter le score OAA', en: 'View the OAA score' }, 'oaa:write': { fr: 'Saisir les axes physique, adaptabilité et social', en: 'Enter the physical, adaptability and social axes' },
  'orientation:read': { fr: 'Consulter l’orientation', en: 'View guidance' }, 'orientation:write': { fr: 'Accompagner l’orientation', en: 'Provide guidance' },
  'predictive:read': { fr: 'Consulter les risques de décrochage (IA)', en: 'View dropout risks (AI)' }, 'public:read': { fr: 'Consulter le site public', en: 'View the public site' },
  'resources:read': { fr: 'Consulter les ressources', en: 'View resources' }, 'resources:write': { fr: 'Publier des ressources', en: 'Publish resources' },
  'schedule:read': { fr: 'Consulter l’emploi du temps', en: 'View the timetable' }, 'schedule:validate': { fr: 'Valider l’emploi du temps', en: 'Validate the timetable' },
  'schedule:write': { fr: 'Construire l’emploi du temps', en: 'Build the timetable' }, 'school:configure': { fr: 'Configurer l’établissement', en: 'Configure the school' },
  'site:write': { fr: 'Modifier le site vitrine', en: 'Edit the school website' }, 'staff:read': { fr: 'Consulter le personnel', en: 'View staff' }, 'staff:write': { fr: 'Gérer le personnel', en: 'Manage staff' },
  'students:erase': { fr: 'Effacer définitivement un dossier élève', en: 'Permanently erase a student file' }, 'students:read': { fr: 'Consulter les élèves', en: 'View students' },
  'students:write': { fr: 'Inscrire et modifier les élèves', en: 'Enrol and edit students' }, 'tenants:manage': { fr: 'Gérer les établissements de la plateforme', en: 'Manage platform schools' },
  'users:manage': { fr: 'Gérer les comptes utilisateurs', en: 'Manage user accounts' }, 'xr:read': { fr: 'Consulter les contenus 3D/AR', en: 'View 3D/AR content' }, 'xr:write': { fr: 'Publier des contenus 3D/AR', en: 'Publish 3D/AR content' },
  'country:manage': { fr: 'Gérer les écoles de son pays', en: 'Manage the schools of the country' }, 'roles:manage': { fr: 'Gérer les rôles et permissions du pays', en: 'Manage the country’s roles and permissions' },
};

export function permissionLabel(code: string, lang: LabelLang): string {
  const s = SPECIAL[code]; if (s) return s[lang];
  const [g, a] = code.split(':');
  const act = ACTIONS[a]?.[lang]; const grp = PERMISSION_GROUPS[g]?.[lang];
  return act && grp ? `${act} · ${grp}` : code;
}
export function permissionGroupLabel(group: string, lang: LabelLang): string { return PERMISSION_GROUPS[group]?.[lang] ?? group; }
