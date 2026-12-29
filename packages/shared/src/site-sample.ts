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

export function sampleSite(i: SampleInput): Record<string, any> {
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
      phone: '+241 00 00 00 00', email: 'contact@exemple.org',
      lat: 0.4162, lng: 9.4673,   // example position (Libreville): the school replaces it with its own
    },
    tour360: { scenes: [] },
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
