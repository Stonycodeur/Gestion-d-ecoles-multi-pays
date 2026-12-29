/** Ready-made content for a school's public site, in French, English and Arabic. Used by the demo seed and by the editor's "fill with an example" button.
 *  Text fields carry the French text under `text` and the translations under `text_en` / `text_ar` (same for `title`, `subtitle`, ...). */
export type SampleType = 'primary' | 'college' | 'lycee' | 'university';
export interface SampleInput { name: string; type: SampleType | string; city?: string | null }

type T3 = { fr: string; en: string; ar: string };
const LEVEL: Record<SampleType, { fr: string; en: string; ar: string; hours: T3 }> = {
  primary: { fr: 'école primaire', en: 'primary school', ar: 'مدرسة ابتدائية', hours: { fr: 'Lundi–vendredi 7h30–15h30', en: 'Monday–Friday 7:30–15:30', ar: 'من الاثنين إلى الجمعة 7:30–15:30' } },
  college: { fr: 'collège', en: 'middle school', ar: 'مدرسة إعدادية', hours: { fr: 'Lundi–vendredi 7h30–16h30', en: 'Monday–Friday 7:30–16:30', ar: 'من الاثنين إلى الجمعة 7:30–16:30' } },
  lycee: { fr: 'lycée', en: 'high school', ar: 'ثانوية', hours: { fr: 'Lundi–vendredi 7h30–17h00', en: 'Monday–Friday 7:30–17:00', ar: 'من الاثنين إلى الجمعة 7:30–17:00' } },
  university: { fr: 'établissement d’enseignement supérieur', en: 'higher-education institution', ar: 'مؤسسة للتعليم العالي', hours: { fr: 'Lundi–samedi 8h00–18h00', en: 'Monday–Saturday 8:00–18:00', ar: 'من الاثنين إلى السبت 8:00–18:00' } },
};
const tri = (key: string, v: T3) => ({ [key]: v.fr, [`${key}_en`]: v.en, [`${key}_ar`]: v.ar });

/** A simple illustrated panorama (an SVG data URL, nothing to host) used for the example virtual tour. */
function panorama(label: string, top: string, bottom: string, kind: 'yard' | 'class' | 'library'): string {
  const body = kind === 'yard'
    ? '<circle cx="1250" cy="90" r="46" fill="#fde68a"/><rect y="270" width="1600" height="130" fill="#86efac"/><rect x="260" y="150" width="520" height="130" fill="#fff" stroke="#94a3b8" stroke-width="4"/><polygon points="240,150 520,80 800,150" fill="#ef4444"/><rect x="480" y="200" width="70" height="80" fill="#60a5fa"/><circle cx="1000" cy="250" r="34" fill="#16a34a"/><rect x="990" y="250" width="20" height="50" fill="#92400e"/>'
    : kind === 'class'
      ? '<rect y="290" width="1600" height="110" fill="#d6b88a"/><rect x="200" y="70" width="520" height="170" fill="#14532d" stroke="#fff" stroke-width="8"/><g fill="#a16207"><rect x="260" y="300" width="130" height="50"/><rect x="480" y="300" width="130" height="50"/><rect x="700" y="300" width="130" height="50"/><rect x="920" y="300" width="130" height="50"/></g><rect x="1100" y="60" width="260" height="170" fill="#bae6fd" stroke="#fff" stroke-width="8"/>'
      : '<rect y="300" width="1600" height="100" fill="#a8825a"/><g><rect x="120" y="70" width="300" height="230" fill="#7c4a1e"/><rect x="520" y="70" width="300" height="230" fill="#8b5a2b"/><rect x="920" y="70" width="300" height="230" fill="#7c4a1e"/></g><g fill="#fbbf24" opacity=".85"><rect x="140" y="95" width="260" height="16"/><rect x="540" y="150" width="260" height="16"/><rect x="940" y="205" width="260" height="16"/></g>';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 400"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs><rect width="1600" height="400" fill="url(#g)"/>${body}<text x="800" y="388" font-family="sans-serif" font-size="26" fill="#0f172a" text-anchor="middle" opacity=".7">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export interface SampleOptions { withContactData?: boolean }
export function sampleSite(i: SampleInput, opt: SampleOptions = {}): Record<string, any> {
  const withContact = opt.withContactData !== false;
  const lv = LEVEL[(i.type as SampleType)] ?? LEVEL.lycee; const n = i.name; const city = i.city || '';
  const where = (fr: string, en: string, ar: string): T3 => ({ fr: city ? `${fr} ${city}` : fr.trim(), en: city ? `${en} ${city}` : en.trim(), ar: city ? `${ar} ${city}` : ar.trim() });
  const loc = where('Situé à', 'Located in', 'يقع في');
  return {
    hero: {
      ...tri('title', { fr: `${n} : former des esprits libres et des talents d’avenir`, en: `${n}: nurturing free minds and tomorrow’s talents`, ar: `${n}: نُكوِّن العقول الحرة ومواهب المستقبل` }),
      ...tri('subtitle', { fr: `Un ${lv.fr} exigeant et bienveillant, où chaque élève est accompagné vers la réussite.`, en: `A demanding and caring ${lv.en}, where every student is guided towards success.`, ar: `${lv.ar} تجمع بين الجدّية والعناية، يُرافَق فيها كل تلميذ نحو النجاح.` }),
      ...tri('cta', { fr: 'Inscrire mon enfant', en: 'Enrol my child', ar: 'سجّلوا ابنكم' }),
      image: '',
    },
    history: tri('text', {
      fr: `${n} est né de la conviction qu’une éducation de qualité change le destin d’une famille et d’une ville. ${loc.fr}, l’établissement a grandi avec ses élèves : de quelques classes à l’origine, il accueille aujourd’hui des centaines d’enfants et de jeunes.\n\nAu fil des années, nous avons modernisé nos salles, ouvert une bibliothèque, équipé nos laboratoires et formé nos équipes aux méthodes actives, sans jamais perdre ce qui fait notre force : la proximité avec les familles.`,
      en: `${n} was founded on the belief that a good education changes the future of a family and a city. ${loc.en}, the school has grown with its students: from a few classes at the start to hundreds of children and young people today.\n\nOver the years we have modernised our classrooms, opened a library, equipped our labs and trained our teams in active teaching methods, without ever losing what makes us strong: closeness with families.`,
      ar: `وُلدت ${n} من قناعة بأن التعليم الجيد يغيّر مصير الأسرة والمدينة. ${loc.ar}، وقد كبرت المؤسسة مع تلاميذها: من بضعة أقسام في البداية إلى مئات الأطفال والشباب اليوم.\n\nوعلى مر السنين حدّثنا القاعات وفتحنا مكتبة وجهّزنا المختبرات ودرّبنا فرقنا على طرائق التعليم النشط، دون أن نفقد ما يمنحنا قوتنا: القرب من الأسر.`,
    }),
    values: tri('text', {
      fr: 'Excellence : nous visons le meilleur de chaque élève, sans le comparer aux autres.\nRespect : des règles claires, un climat de confiance, une école où l’on s’écoute.\nSolidarité : l’entraide, le sport et l’engagement citoyen font partie du programme.\nOuverture : langues, numérique, culture et découverte du monde du travail.',
      en: 'Excellence: we aim for the best in every student, never comparing them with others.\nRespect: clear rules, a climate of trust, a school where people listen.\nSolidarity: mutual help, sport and civic engagement are part of the curriculum.\nOpenness: languages, digital skills, culture and discovery of the working world.',
      ar: 'التميّز: نسعى إلى أفضل ما في كل تلميذ دون مقارنته بغيره.\nالاحترام: قواعد واضحة وأجواء ثقة ومدرسة يُصغى فيها بعضنا إلى بعض.\nالتضامن: التعاون والرياضة والمشاركة المواطِنة جزء من البرنامج.\nالانفتاح: اللغات والتقنيات الرقمية والثقافة واكتشاف عالم العمل.',
    }),
    facilities: tri('text', {
      fr: 'Salles de classe lumineuses et équipées · Bibliothèque et salle de lecture · Laboratoire de sciences · Salle informatique connectée · Terrain de sport et cour ombragée · Cantine · Infirmerie · Espace parents.',
      en: 'Bright, well-equipped classrooms · Library and reading room · Science lab · Connected computer room · Sports field and shaded yard · Canteen · Infirmary · Parents’ area.',
      ar: 'قاعات دراسة مضيئة ومجهّزة · مكتبة وقاعة مطالعة · مختبر علوم · قاعة حاسوب متصلة · ملعب رياضي وساحة مظلّلة · مطعم · مستوصف · فضاء للأولياء.',
    }),
    faculty: tri('text', {
      fr: 'Notre équipe réunit des enseignants diplômés et expérimentés, une direction à l’écoute, des assistants d’éducation présents à chaque récréation et une équipe administrative disponible pour les familles. La formation continue est un engagement de l’établissement.',
      en: 'Our team brings together qualified, experienced teachers, a listening management, education assistants present at every break and an administrative team available to families. Continuing training is a commitment of the school.',
      ar: 'يضم فريقنا أساتذة مؤهلين وذوي خبرة، وإدارة تُصغي، ومساعدي تربية حاضرين في كل استراحة، وفريقًا إداريًا في خدمة الأسر. والتكوين المستمر التزام من المؤسسة.',
    }),
    programs: tri('text', {
      fr: `${n} propose un parcours complet, du suivi quotidien aux projets de fin d’année. Les enseignements s’appuient sur le programme national et sont enrichis d’ateliers : lecture, sciences, informatique, arts et sport. Retrouvez ci-dessous nos formations, leurs conditions d’admission et les places disponibles.`,
      en: `${n} offers a complete path, from daily follow-up to end-of-year projects. Teaching follows the national curriculum and is enriched with workshops: reading, science, computing, arts and sport. Below you will find our programmes, their admission conditions and the seats available.`,
      ar: `تقدّم ${n} مسارًا متكاملًا من المتابعة اليومية إلى مشاريع نهاية السنة. يعتمد التدريس على البرنامج الوطني ويُغنيه بورشات: القراءة والعلوم والإعلاميات والفنون والرياضة. تجدون أدناه تكويناتنا وشروط القبول والمقاعد المتاحة.`,
    }),
    contact_info: {
      ...tri('text', { fr: 'Une question sur l’inscription, les frais ou la vie de l’école ? Écrivez-nous ou passez nous voir : nous répondons sous 48 heures ouvrées.', en: 'A question about enrolment, fees or school life? Write to us or drop by: we reply within 48 working hours.', ar: 'هل لديكم سؤال عن التسجيل أو الرسوم أو الحياة المدرسية؟ راسلونا أو زورونا: نجيب خلال 48 ساعة عمل.' }),
      ...tri('address', { fr: city ? `Centre-ville, ${city}` : 'Adresse de l’établissement', en: city ? `Town centre, ${city}` : 'School address', ar: city ? `وسط المدينة، ${city}` : 'عنوان المؤسسة' }),
      ...tri('hours', lv.hours),
      ...(withContact ? { phone: '+241 00 00 00 00', email: 'contact@exemple.org', lat: 0.4162, lng: 9.4673 } : {}),   // example values (Libreville): the school replaces them with its own
    },
    tour360: { scenes: [
      { id: 's1', ...tri('title', { fr: 'La cour de récréation', en: 'The playground', ar: 'ساحة الاستراحة' }), image_url: panorama('La cour · Playground · الساحة', '#bae6fd', '#e0f2fe', 'yard') },
      { id: 's2', ...tri('title', { fr: 'Une salle de classe', en: 'A classroom', ar: 'قاعة دراسة' }), image_url: panorama('Salle de classe · Classroom · قاعة دراسة', '#fef9c3', '#fde68a', 'class') },
      { id: 's3', ...tri('title', { fr: 'La bibliothèque', en: 'The library', ar: 'المكتبة' }), image_url: panorama('Bibliothèque · Library · المكتبة', '#fde68a', '#fed7aa', 'library') },
    ] },
    levels: tri('text', { fr: 'Du premier au dernier niveau, chaque classe est suivie par une équipe dédiée. Voici les niveaux ouverts cette année.', en: 'From the first level to the last, each class is followed by a dedicated team. Here are the levels open this year.', ar: 'من المستوى الأول إلى الأخير، يتابع كل قسم فريق مخصّص. هذه هي المستويات المفتوحة هذه السنة.' }),
    results: tri('text', { fr: 'Nous publions chaque année nos taux de réussite aux examens officiels. Les chiffres portant sur de très petits groupes ne sont pas affichés, pour protéger la vie privée des élèves.', en: 'Every year we publish our success rates in the official exams. Figures about very small groups are not shown, to protect students’ privacy.', ar: 'ننشر كل سنة نسب نجاحنا في الامتحانات الرسمية. لا تُعرض الأرقام المتعلقة بمجموعات صغيرة جدًا حمايةً لخصوصية التلاميذ.' }),
    news: tri('text', { fr: 'Retrouvez ici les annonces, les événements et les temps forts de la vie de l’établissement.', en: 'Find here the announcements, events and highlights of school life.', ar: 'تجدون هنا الإعلانات والأحداث وأبرز لحظات الحياة المدرسية.' }),
    enrol: {
      ...tri('text', { fr: 'Inscrire votre enfant prend quelques minutes. Remplissez le formulaire : l’établissement étudie votre demande et vous recontacte.', en: 'Enrolling your child takes a few minutes. Fill in the form: the school reviews your request and gets back to you.', ar: 'تسجيل ابنكم لا يستغرق سوى دقائق. املأوا الاستمارة: تدرس المؤسسة طلبكم وتتصل بكم.' }),
      ...tri('steps', { fr: 'Remplissez le formulaire en ligne\nL’établissement étudie votre demande\nVous êtes contacté pour finaliser le dossier\nVotre enfant rejoint sa classe à la rentrée', en: 'Fill in the online form\nThe school reviews your request\nYou are contacted to complete the file\nYour child joins their class at the start of the year', ar: 'املأوا الاستمارة عبر الإنترنت\nتدرس المؤسسة طلبكم\nنتصل بكم لاستكمال الملف\nيلتحق ابنكم بقسمه عند الدخول المدرسي' }),
    },
    tour: tri('text', { fr: 'Parcourez nos espaces comme si vous y étiez : faites glisser l’image pour regarder autour de vous.', en: 'Walk through our spaces as if you were there: drag the picture to look around.', ar: 'تجوّلوا في فضاءاتنا كأنكم هناك: اسحبوا الصورة للنظر حولكم.' }),
    blocks: {
      items: [
        { ...tri('title', { fr: 'Le mot de la direction', en: 'A word from the head', ar: 'كلمة الإدارة' }), ...tri('text', { fr: 'Bienvenue ! Notre priorité est que chaque enfant se sente en confiance, apprenne avec plaisir et révèle ses talents. Nous serons heureux de vous accueillir.', en: 'Welcome! Our priority is that every child feels confident, learns with pleasure and discovers their talents. We would be delighted to welcome you.', ar: 'مرحبًا بكم! أولويتنا أن يشعر كل طفل بالثقة ويتعلم بمتعة ويكتشف مواهبه. يسعدنا استقبالكم.' }), page: 'presentation', slot: 'top', style: 'quote' },
        { ...tri('title', { fr: 'Inscriptions ouvertes', en: 'Enrolment is open', ar: 'التسجيل مفتوح' }), ...tri('text', { fr: 'Les dossiers de la prochaine rentrée sont ouverts. Inscrivez-vous en ligne en quelques minutes.', en: 'Applications for the next school year are open. Enrol online in a few minutes.', ar: 'باب التسجيل للدخول المدرسي المقبل مفتوح. سجّلوا عبر الإنترنت في دقائق.' }), page: 'presentation', slot: 'right', style: 'highlight' },
        { ...tri('title', { fr: 'Vie de l’école', en: 'School life', ar: 'الحياة المدرسية' }), ...tri('text', { fr: 'Sorties pédagogiques, fête de l’école, tournois sportifs, clubs de lecture et de sciences : toute l’année, la vie scolaire déborde de la classe.', en: 'Field trips, school fair, sports tournaments, reading and science clubs: all year round, school life goes beyond the classroom.', ar: 'رحلات تربوية وحفل المدرسة ودوريات رياضية ونوادي للقراءة والعلوم: طوال السنة تتجاوز الحياة المدرسية حدود القسم.' }), page: 'presentation', slot: 'left', style: 'card' },
        { ...tri('title', { fr: 'Frais et bourses', en: 'Fees and scholarships', ar: 'الرسوم والمنح' }), ...tri('text', { fr: 'Les frais de scolarité sont payables en plusieurs échéances. Des remises existent pour les fratries et des aides pour les familles en difficulté : contactez l’administration.', en: 'Tuition can be paid in several instalments. Discounts exist for siblings and help for families in need: contact the administration.', ar: 'تُؤدّى الرسوم على أقساط. هناك تخفيضات للإخوة ومساعدات للأسر المحتاجة: تواصلوا مع الإدارة.' }), page: 'programs', slot: 'bottom', style: 'card' },
        { ...tri('title', { fr: 'Venir nous voir', en: 'Come and visit', ar: 'تفضلوا بزيارتنا' }), ...tri('text', { fr: 'Des visites de l’établissement sont organisées chaque semaine sur rendez-vous. Appelez-nous pour réserver votre créneau.', en: 'School visits are organised every week by appointment. Call us to book your slot.', ar: 'تُنظَّم زيارات للمؤسسة كل أسبوع بموعد مسبق. اتصلوا بنا لحجز موعدكم.' }), page: 'contact', slot: 'right', style: 'highlight' },
      ],
    },
  };
}

/** The text of one field in the visitor's language: `key_en` / `key_ar`, falling back to the French (base) text. */
export function pickText(o: Record<string, any> | null | undefined, key: string, lang: string): string {
  if (!o) return '';
  const v = lang === 'fr' ? undefined : o[`${key}_${lang}`];
  return typeof v === 'string' && v.trim() ? v : (typeof o[key] === 'string' ? o[key] : '');
}
