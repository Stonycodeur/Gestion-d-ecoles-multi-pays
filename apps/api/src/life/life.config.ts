/** School-life entities (discipline, class councils, canteen, transport, library, infirmary). Declarative: the service builds validated reads and writes from this table. */
export type ColType = 'text' | 'date' | 'int' | 'num' | 'bool' | 'json' | 'ts' | 'uuid';
export interface Col { n: string; t: ColType; req?: boolean; en?: string[]; max?: number; lo?: number; hi?: number }
export interface Ent {
  table: string; mod: 'discipline' | 'council' | 'canteen' | 'transport' | 'library' | 'infirmary';
  cols: Col[]; order: string; filters: string[];
  student?: boolean;      // rows belong to a student: students and guardians see only their own (their children's)
  open?: boolean;         // readable by every role that holds the read right (menus, routes, catalogue)
  ownFilter?: string;     // extra condition for students and guardians
  classVia?: 'class_id' | 'council';   // teachers see only the classes they teach
  stamp?: string;         // column filled with the author's id
}
export const MODULE = 'module-school-life';
const D = (n: string, req = false): Col => ({ n, t: 'date', req });
const T = (n: string, req = false, max = 500): Col => ({ n, t: 'text', req, max });
const U = (n: string, req = false): Col => ({ n, t: 'uuid', req });

export const ENTITIES: Record<string, Ent> = {
  incidents: { table: 'discipline_incidents', mod: 'discipline', student: true, stamp: 'reported_by', ownFilter: "status <> 'open'", order: 'occurred_on DESC, created_at DESC', filters: ['student_id', 'status', 'kind'],
    cols: [U('student_id', true), D('occurred_on'), { n: 'kind', t: 'text', en: ['incident', 'sanction', 'reward'] }, T('category', false, 80), T('description', true, 2000), T('sanction_type', false, 80), D('sanction_until'),
      { n: 'points', t: 'int', lo: -100, hi: 100 }, { n: 'status', t: 'text', en: ['open', 'validated', 'closed'] }] },
  councils: { table: 'class_councils', mod: 'council', classVia: 'class_id', order: 'school_year DESC, held_on DESC NULLS LAST', filters: ['class_id', 'period_code', 'school_year', 'status'],
    cols: [U('class_id', true), T('period_code', true, 40), T('school_year', true, 20), D('held_on'), { n: 'status', t: 'text', en: ['draft', 'validated'] }, T('president', false, 120), T('notes', false, 4000)] },
  decisions: { table: 'council_decisions', mod: 'council', student: true, classVia: 'council', ownFilter: "council_id IN (SELECT id FROM class_councils WHERE status = 'validated')", order: 'created_at', filters: ['council_id', 'student_id'],
    cols: [U('council_id', true), U('student_id', true), { n: 'decision', t: 'text', req: true, en: ['passage', 'repeat', 'orientation', 'congratulations', 'encouragements', 'honour_roll', 'work_warning', 'conduct_warning', 'blame', 'none'] }, T('appreciation', false, 1000)] },
  menus: { table: 'canteen_menus', mod: 'canteen', open: true, order: 'on_date DESC', filters: ['on_date'],
    cols: [D('on_date', true), { n: 'meal', t: 'text', en: ['breakfast', 'lunch', 'snack', 'dinner'] }, T('items', true, 1000), { n: 'price', t: 'num', lo: 0, hi: 10000000 }] },
  'canteen-subscriptions': { table: 'canteen_subscriptions', mod: 'canteen', student: true, order: 'created_at DESC', filters: ['student_id', 'active'],
    cols: [U('student_id', true), { n: 'plan', t: 'text', en: ['daily', 'weekly', 'monthly', 'term', 'occasional'] }, { n: 'days', t: 'json' }, { n: 'active', t: 'bool' }, D('starts_on'), D('ends_on')] },
  'canteen-meals': { table: 'canteen_meals', mod: 'canteen', student: true, order: 'on_date DESC', filters: ['student_id', 'on_date'], cols: [U('student_id', true), D('on_date')] },
  routes: { table: 'transport_routes', mod: 'transport', open: true, order: 'name', filters: [],
    cols: [T('name', true, 120), { n: 'stops', t: 'json' }, T('driver_name', false, 120), T('vehicle', false, 120), { n: 'capacity', t: 'int', lo: 1, hi: 500 }, T('morning_time', false, 10), T('evening_time', false, 10)] },
  'transport-subscriptions': { table: 'transport_subscriptions', mod: 'transport', student: true, order: 'created_at DESC', filters: ['student_id', 'route_id', 'active'],
    cols: [U('student_id', true), U('route_id', true), T('stop_name', false, 120), { n: 'direction', t: 'text', en: ['both', 'morning', 'evening'] }, { n: 'active', t: 'bool' }] },
  books: { table: 'library_books', mod: 'library', open: true, order: 'title', filters: ['category'],
    cols: [T('title', true, 200), T('author', false, 150), T('isbn', false, 30), T('category', false, 80), { n: 'copies', t: 'int', lo: 1, hi: 1000 }] },
  loans: { table: 'library_loans', mod: 'library', student: true, order: 'loaned_on DESC', filters: ['student_id', 'book_id'],
    cols: [U('book_id', true), U('student_id', true), D('loaned_on'), D('due_on', true), D('returned_on')] },
  visits: { table: 'infirmary_visits', mod: 'infirmary', student: true, stamp: 'recorded_by', order: 'visited_at DESC', filters: ['student_id'],
    cols: [U('student_id', true), { n: 'visited_at', t: 'ts' }, T('reason', true, 500), T('care', false, 1000), { n: 'outcome', t: 'text', en: ['returned_to_class', 'sent_home', 'referred', 'other'] }, { n: 'guardian_notified', t: 'bool' }] },
};
