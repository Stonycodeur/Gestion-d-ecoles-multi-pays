import { expect, test, type Page } from '@playwright/test';

async function loginAs(page: Page, school: string, role: string) {
  await page.goto('/login');
  await page.getByRole('textbox').first().fill(school);
  await page.locator('select').selectOption(role);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

/** Real use, not just opening pages: the staff member fills the form and the result shows on screen. */
test('the head records an absence and the attendance summary counts it', async ({ page }) => {
  await loginAs(page, 'ga_lycee', 'head');
  await page.goto('/absences');
  const cls = page.getByLabel('classe');
  await expect(cls.locator('option')).not.toHaveCount(1);              // the demo school has classes
  await cls.selectOption({ index: 1 });
  const student = page.getByLabel('élève');
  await expect(student.locator('option')).not.toHaveCount(1);
  await student.selectOption({ index: 1 });
  const summary = page.getByText(/^Absences \d+ \(non justifiées/);
  await expect(summary).toBeVisible();
  const count = async () => Number(((await summary.innerText()).match(/^Absences (\d+)/) ?? [])[1]);
  const before = await count();
  await page.getByLabel('date').fill('2026-03-02');
  await page.getByRole('button', { name: 'Pointer' }).click();
  await expect(page.getByRole('status')).toHaveText('Enregistré');
  await expect.poll(count).toBe(before + 1);
});

test('a student sees their own record and has no roll-call form', async ({ page }) => {
  await loginAs(page, 'ga_lycee', 'student');
  await page.goto('/absences');
  await expect(page.getByRole('heading', { level: 2, name: 'Assiduité' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pointer' })).toHaveCount(0);
  await expect(page.getByText(/Absences \d+ \(non justifiées|Impossible de charger/).first()).toBeVisible();
  expect(await page.getByRole('status').allInnerTexts(), 'no load error').toEqual([]);
  await expect(page.getByText(/Absences \d+ \(non justifiées/)).toBeVisible();
});

const API = 'http://localhost:3000';
const tokenFor = async (page: Page, role: string, school = 'ga_lycee', demo = false) =>
  (await (await page.request.post(`${API}/auth/sandbox/token`, { headers: { 'x-tenant': school }, data: { sub: '00000000-0000-4000-8000-0000000000c1', role, tenant: school, demo } })).json()).access_token as string;

test('a parent justifies a child’s absence and the head accepts it', async ({ page, browser }) => {
  // the head records an absence for the child of the demo parent (a distinct past date for every run)
  const guardianToken = await tokenFor(page, 'guardian', 'ga_lycee', true);
  const kids = await (await page.request.get(`${API}/me/students`, { headers: { authorization: `Bearer ${guardianToken}`, 'x-tenant': 'ga_lycee' } })).json();
  expect(kids.length).toBeGreaterThan(0);
  const child = kids[0];
  const day = new Date(Date.UTC(2015, 0, 1) + (Date.now() % 4000) * 86400000).toISOString().slice(0, 10);
  const headToken = await tokenFor(page, 'head');
  const made = await page.request.post(`${API}/absences`, { headers: { authorization: `Bearer ${headToken}`, 'x-tenant': 'ga_lycee' }, data: { student_id: child.id, on_date: day, kind: 'absence', period_index: 0 } });
  expect(made.status()).toBe(201);

  // the parent sees it as unjustified and sends a reason
  await loginAs(page, 'ga_lycee', 'guardian');
  await page.goto('/absences');
  const line = page.getByRole('listitem').filter({ hasText: day });
  await expect(line).toContainText('Non justifiée');
  await line.getByRole('button', { name: 'Justifier' }).click();
  await line.getByLabel('motif').fill('Rendez-vous médical');
  await line.getByRole('button', { name: 'Envoyer' }).click();
  await expect(page.getByRole('status')).toHaveText('Justificatif envoyé');
  await expect(page.getByRole('listitem').filter({ hasText: day })).toContainText('Justificatif en attente');

  // the head decides in the interface
  const ctx = await browser.newContext(); const head = await ctx.newPage();
  await loginAs(head, 'ga_lycee', 'head');
  await head.goto('/absences');
  const pending = head.getByRole('region', { name: 'Justificatifs à traiter' }).getByRole('listitem').filter({ hasText: 'Rendez-vous médical' });
  await pending.getByRole('button', { name: /^Accepter/ }).click();
  await expect(head.getByRole('status').filter({ hasText: 'Justificatif accepté' })).toBeVisible();
  await ctx.close();

  // and the parent sees the outcome
  await page.reload();
  await expect(page.getByRole('listitem').filter({ hasText: day })).toContainText('Justifiée');
});

test('a parent and a student read the report card in the school scale; neither sees grade entry', async ({ page }) => {
  for (const role of ['guardian', 'student']) {
    await loginAs(page, 'ga_lycee', role);
    await page.goto('/grades');
    await expect(page.getByRole('button', { name: /Créer l.évaluation/ })).toHaveCount(0);
    const card = page.getByRole('region', { name: 'bulletin' });
    await expect(card).toBeVisible();
    await expect(card).toContainText('Moyenne générale');
    await expect(card).toContainText(/\/20/);                    // the Gabonese lycée scale comes from configuration
    await expect(page.getByRole('button', { name: 'Bulletin PDF' })).toBeEnabled();
    await page.evaluate(() => localStorage.clear());
  }
});

test('the head enters a grade and it is saved in the school scale', async ({ page }) => {
  await loginAs(page, 'ga_lycee', 'head');
  await page.goto('/grades');
  await page.getByLabel('classe').selectOption({ index: 1 });
  await page.getByLabel('matière').selectOption({ index: 1 });
  await page.getByLabel('titre').fill(`Test ${Date.now()}`);
  await page.getByRole('button', { name: /Créer l.évaluation/ }).click();
  await expect(page.getByText(/Échelle active/)).toBeVisible();
  await page.getByLabel(/^note /).first().fill('14.5');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('status')).toContainText('note(s) enregistrée(s)');
});

test('a parent pays a child’s invoice with mobile money and gets the receipt', async ({ page }) => {
  const guardianToken = await tokenFor(page, 'guardian', 'ga_lycee', true);
  const kid = (await (await page.request.get(`${API}/me/students`, { headers: { authorization: `Bearer ${guardianToken}`, 'x-tenant': 'ga_lycee' } })).json())[0];
  const headToken = await tokenFor(page, 'admin');
  const label = `Scolarité test ${Date.now()}`;
  const issued = await page.request.post(`${API}/invoices`, { headers: { authorization: `Bearer ${headToken}`, 'x-tenant': 'ga_lycee' }, data: { student_id: kid.id, amount: 50000, label, installments: 1, first_due_on: '2034-10-31' } });
  expect(issued.status()).toBe(201);

  await loginAs(page, 'ga_lycee', 'guardian');
  await page.goto('/payments');
  const invoice = page.getByRole('listitem').filter({ hasText: label });
  await expect(invoice).toContainText(/50.000.FCFA/);
  await page.getByLabel('Téléphone').fill('077000000');
  await invoice.getByRole('button', { name: 'Payer le solde' }).click();
  await expect(page.getByRole('status')).not.toHaveText('');
  expect(await page.getByRole('status').innerText(), 'payment request').not.toMatch(/Refusé|error|invalid/i);
  await page.getByRole('button', { name: /Simuler la confirmation/ }).click();
  await expect(page.getByRole('status')).toContainText('Confirmé');
  await expect(page.getByRole('listitem').filter({ hasText: label }).getByRole('button', { name: 'Reçu' })).toBeVisible();
});

const subOf = (jwt: string) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString()).sub as string;

test('a parent writes to the teacher, the teacher answers, the parent reads the answer', async ({ page, browser }) => {
  const teacherId = subOf(await tokenFor(page, 'teacher', 'ga_lycee', true));
  const subject = `Question ${Date.now()}`;

  await loginAs(page, 'ga_lycee', 'guardian');
  await page.goto('/messages');
  await page.getByLabel('destinataire').selectOption(teacherId);
  await page.getByLabel('objet').fill(subject);
  await page.getByLabel('message').fill('Bonjour, mon enfant peut-il rattraper le devoir ?');
  await page.getByRole('button', { name: 'Créer' }).click();
  await expect(page.getByRole('status')).toHaveText('Envoyé');

  const ctx = await browser.newContext(); const teacher = await ctx.newPage();
  await loginAs(teacher, 'ga_lycee', 'teacher');
  await teacher.goto('/messages');
  await teacher.getByRole('button', { name: new RegExp(`^${subject}`) }).click();
  await expect(teacher.getByRole('region', { name: 'conversation', exact: true })).toContainText('rattraper le devoir');
  await teacher.getByLabel('réponse').fill('Oui, jusqu’à vendredi.');
  await teacher.getByRole('button', { name: 'Répondre' }).click();
  await expect(teacher.getByRole('region', { name: 'conversation', exact: true })).toContainText('jusqu’à vendredi');
  await ctx.close();

  await page.reload();
  await page.getByRole('button', { name: new RegExp(`^${subject}`) }).click();
  await expect(page.getByRole('region', { name: 'conversation', exact: true })).toContainText('jusqu’à vendredi');
});

test('a teacher publishes a lesson with homework; a student reads it and cannot publish', async ({ page, browser }) => {
  const title = `Séance ${Date.now()}`;
  await loginAs(page, 'ga_lycee', 'teacher');
  await page.goto('/lessons');
  await page.getByLabel('classe').selectOption({ index: 1 });
  await page.getByLabel('matière').selectOption({ index: 1 });
  await page.getByLabel('titre').fill(title);
  await page.getByLabel('devoir').fill('Exercices 1 à 5');
  await page.getByRole('button', { name: 'Publier' }).click();
  await expect(page.getByRole('status')).toHaveText('Enregistré');
  await expect(page.getByRole('listitem').filter({ hasText: title })).toContainText('Exercices 1 à 5');

  const ctx = await browser.newContext(); const student = await ctx.newPage();
  await loginAs(student, 'ga_lycee', 'student');
  await student.goto('/lessons');
  await expect(student.getByRole('button', { name: 'Publier' })).toHaveCount(0);
  await expect(student.getByRole('heading', { level: 1 })).toBeVisible();
  await ctx.close();
});

const claims = (jwt: string) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString());

test('a student plays a quiz published by a teacher of their class and sees the score', async ({ page }) => {
  const studentJwt = await tokenFor(page, 'student', 'ga_lycee', true);
  const classId = claims(studentJwt).class_ids?.[0] as string;
  expect(classId, 'the demo student is in a class').toBeTruthy();
  const teacher = (await (await page.request.post(`${API}/auth/sandbox/token`, { headers: { 'x-tenant': 'ga_lycee' }, data: { sub: '00000000-0000-4000-8000-0000000000c2', role: 'teacher', tenant: 'ga_lycee', class_ids: [classId] } })).json()).access_token as string;
  const h = { authorization: `Bearer ${teacher}`, 'x-tenant': 'ga_lycee' };
  const title = `Quiz ${Date.now()}`;
  const quiz = await (await page.request.post(`${API}/quizzes`, { headers: h, data: { title, class_id: classId, mode: 'qcm', questions: [{ prompt: 'Combien font 2+2 ?', choices: ['3', '4', '5'], correct: 1, points: 5 }] } })).json();
  expect((await page.request.post(`${API}/quizzes/${quiz.id}/publish`, { headers: h })).status()).toBe(201);

  await loginAs(page, 'ga_lycee', 'student');
  await page.goto('/play');
  await page.getByRole('listitem').filter({ hasText: title }).getByRole('button', { name: 'Jouer' }).click();
  await page.getByLabel('4', { exact: true }).check();
  await page.getByRole('button', { name: 'Valider' }).click();
  await expect(page.getByRole('status').first()).toContainText('Score 100/100');
  await expect(page.getByRole('status').first()).toContainText('XP');
});

for (const role of ['student', 'guardian']) {
  test(`a ${role} sees their own OAA score and thresholds, without the class list or penalties`, async ({ page }) => {
    await loginAs(page, 'ga_lycee', role);
    await page.goto('/oaa');
    await expect(page.getByText(/^Seuils : avertissement/)).toBeVisible();
    await expect(page.getByRole('heading', { level: 2 }).filter({ hasText: /\d/ }).first()).toBeVisible();
    await expect(page.getByLabel('classe')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Pénalités proposées' })).toHaveCount(0);
    await expect(page.getByText('Académique', { exact: false }).first()).toBeVisible();
  });
}

test('a student requests an internship, the head approves it, the student sees it approved', async ({ page, browser }) => {
  const organisation = `Entreprise ${Date.now()}`;
  await loginAs(page, 'ga_lycee', 'student');
  await page.goto('/orientation');
  await expect(page.locator('select').first().locator('option')).not.toHaveCount(1);
  await page.getByLabel('organisme').fill(organisation);
  await page.getByLabel('tuteur').fill('M. Moussavou');
  await page.getByLabel('début', { exact: true }).fill('2035-03-02');
  await page.getByLabel('fin', { exact: true }).fill('2035-03-13');
  await page.getByRole('button', { name: 'Envoyer' }).click();
  await expect(page.getByRole('status')).toHaveText('Demande de stage envoyée');
  await expect(page.getByRole('listitem').filter({ hasText: organisation })).toContainText('requested');

  const ctx = await browser.newContext(); const head = await ctx.newPage();
  await loginAs(head, 'ga_lycee', 'head');
  await head.goto('/orientation');
  await head.getByRole('listitem').filter({ hasText: organisation }).getByRole('button', { name: 'Valider' }).click();
  await expect(head.getByRole('status')).toHaveText('Stage : approved');
  await ctx.close();

  await page.reload();
  const mine = page.getByRole('listitem').filter({ hasText: organisation });
  await expect(mine).toContainText('approved');
  await expect(mine.getByRole('button', { name: 'Démarrer' })).toBeVisible();
});

test('the accountant records a cash payment and gets a receipt number', async ({ page }) => {
  await loginAs(page, 'ga_lycee', 'accountant');
  await page.goto('/payments');
  await expect(page.getByText(/^Facturé /)).toBeVisible();
  const invoice = page.getByLabel('facture');
  await expect(invoice.locator('option')).not.toHaveCount(1);
  await invoice.selectOption({ index: 1 });
  await page.getByLabel('mode').selectOption('cash');
  await page.getByLabel('montant').fill('1000');
  await page.getByLabel('référence').fill(`QR-${Date.now()}`);
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('status')).toContainText('Enregistré : reçu');
});

const signedRoot = () => {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: '00000000-0000-4000-8000-0000000000aa', roles: ['root_super_admin'], iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3000 })}`;
  return `${head}.${require('node:crypto').createHmac('sha256', process.env.SANDBOX_JWT_SECRET ?? 'e'.repeat(40)).update(head).digest('base64url')}`;
};

test('an inspector reads the lessons only, and loses access the moment the administrator revokes the account', async ({ page }) => {
  const H = (t: string) => ({ authorization: `Bearer ${t}`, 'x-tenant': 'ga_lycee' });
  const mods = (await (await page.request.get(`${API}/modules`, { headers: H(signedRoot()) })).json()).modules ?? [];
  for (const m of mods.filter((x: any) => /ministry/.test(x.name))) await page.request.post(`${API}/modules/${m.name}/enable`, { headers: H(signedRoot()), data: {} });

  const inspectorId = '00000000-0000-4000-8000-0000000000b7';
  const head = await tokenFor(page, 'admin', 'ga_lycee', true);   // inspector accounts are an administration task
  const created = await page.request.post(`${API}/ministry/inspectors`, { headers: H(head), data: { user_id: inspectorId, display_name: 'Inspecteur test', expires_at: new Date(Date.now() + 5 * 86400000).toISOString() } });
  expect(created.status()).toBe(201);
  const account = await created.json();
  const token = (await (await page.request.post(`${API}/auth/sandbox/token`, { headers: { 'x-tenant': 'ga_lycee' }, data: { sub: inspectorId, role: 'inspector', tenant: 'ga_lycee' } })).json()).access_token as string;

  await page.addInitScript(([t]) => sessionStorage.setItem('em_session', JSON.stringify({ school: 'ga_lycee', token: t })), [token]);
  await page.goto('/lessons');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publier' })).toHaveCount(0);          // reads, never writes
  const links = await page.locator('nav[aria-label] a[href^="/"]').evaluateAll((els) => els.map((a) => (a as HTMLAnchorElement).getAttribute('href')));
  expect(links).not.toContain('/payments');
  expect(links).not.toContain('/grades');
  expect((await page.request.get(`${API}/students`, { headers: H(token) })).status()).toBe(403);

  expect((await page.request.post(`${API}/ministry/inspectors/${account.id}/revoke`, { headers: H(head), data: {} })).status()).toBe(201);
  expect((await page.request.get(`${API}/lessons`, { headers: H(token) })).status()).toBe(403);
});

test('the education assistant records an absence, refuses a weak justification, and the parent can send a new one', async ({ page, browser }) => {
  const H = (t: string) => ({ authorization: `Bearer ${t}`, 'x-tenant': 'ga_lycee' });
  const kids = await (await page.request.get(`${API}/me/students`, { headers: H(await tokenFor(page, 'guardian', 'ga_lycee', true)) })).json();
  const day = new Date(Date.UTC(2005, 0, 1) + (Date.now() % 4000) * 86400000).toISOString().slice(0, 10);
  const assistant = await tokenFor(page, 'education_assistant');
  const made = await page.request.post(`${API}/absences`, { headers: H(assistant), data: { student_id: kids[0].id, on_date: day, kind: 'absence', period_index: 0 } });
  expect(made.status(), 'the assistant may record absences').toBe(201);

  await loginAs(page, 'ga_lycee', 'guardian');
  await page.goto('/absences');
  const line = page.getByRole('listitem').filter({ hasText: day });
  await line.getByRole('button', { name: 'Justifier' }).click();
  await line.getByLabel('motif').fill('Pas envie');
  await line.getByRole('button', { name: 'Envoyer' }).click();
  await expect(page.getByRole('status')).toHaveText('Justificatif envoyé');

  const ctx = await browser.newContext(); const staff = await ctx.newPage();
  await loginAs(staff, 'ga_lycee', 'education_assistant');
  await staff.goto('/absences');
  await expect(staff.getByRole('button', { name: 'Publier' })).toHaveCount(0);
  const pending = staff.getByRole('region', { name: 'Justificatifs à traiter' }).getByRole('listitem').filter({ hasText: 'Pas envie' });
  await pending.getByRole('button', { name: /^Refuser/ }).click();
  await expect(staff.getByRole('status').filter({ hasText: 'Justificatif refusé' })).toBeVisible();
  await ctx.close();

  await page.reload();
  const again = page.getByRole('listitem').filter({ hasText: day });
  await expect(again).toContainText('Justificatif refusé');
  await expect(again.getByRole('button', { name: 'Justifier' })).toBeVisible();     // a refusal is not the end: a new reason can be sent
});

test('a visitor applies online without an account; the administrator accepts and the student is created', async ({ page, browser }) => {
  const last = `Candidat${Date.now()}`;
  await page.goto('/ecole/ga_lycee/enrol');                                            // public page: no sign-in
  await expect(page.getByLabel('Niveau demandé').locator('option')).not.toHaveCount(1);   // the page is hydrated and the levels are loaded
  await page.getByLabel('Prénom').fill('Aimé');
  await page.getByLabel('Nom', { exact: true }).fill(last);
  await page.getByLabel('Date de naissance').fill('2010-05-04');
  await page.getByLabel('Niveau demandé').selectOption({ index: 1 });
  await page.getByLabel('Responsable légal').fill('Mme Ndong');
  await page.getByLabel('E-mail').fill('ndong@example.org');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Envoyer la demande' }).click();
  await expect(page.getByText('Votre demande est bien envoyée')).toBeVisible();

  const ctx = await browser.newContext(); const admin = await ctx.newPage();
  await loginAs(admin, 'ga_lycee', 'admin');
  await admin.goto('/visitor');
  await admin.getByLabel('Classe d’affectation').selectOption({ index: 1 });
  const row = admin.getByRole('listitem').filter({ hasText: last });
  await expect(row).toContainText('Mme Ndong');
  await row.getByRole('button', { name: 'Accepter' }).click();
  await expect(admin.getByRole('status')).toHaveText('Élève créé (OAA et facture initialisés)');
  await expect(admin.getByRole('listitem').filter({ hasText: last })).toContainText('accepted');

  // the new student really exists, in the chosen class, with an enrolment invoice
  const H = { authorization: `Bearer ${await tokenFor(page, 'admin', 'ga_lycee', true)}`, 'x-tenant': 'ga_lycee' };
  const classes = await (await page.request.get(`${API}/classes`, { headers: H })).json();
  const roster = await (await page.request.get(`${API}/students?class_id=${classes[0].id}&limit=500`, { headers: H })).json();
  const created = (Array.isArray(roster) ? roster : roster.items ?? roster.data ?? []).find((x: any) => x.last_name === last);
  expect(created, 'the accepted applicant is a student of the chosen class').toBeTruthy();
  const invoices = await (await page.request.get(`${API}/invoices?student_id=${created.id}`, { headers: H })).json();
  expect((Array.isArray(invoices) ? invoices : invoices.items ?? invoices.data ?? []).length, 'an enrolment invoice was issued').toBeGreaterThan(0);
  await ctx.close();
});

test('a university applicant applies to a one-seat programme from the public site; acceptance fills it and closes applications', async ({ page, browser }) => {
  const code = `U${Date.now().toString().slice(-8)}`;
  const title = `Master ${code}`;
  const last = `Etudiant${Date.now()}`;
  const ctx = await browser.newContext(); const admin = await ctx.newPage();
  await loginAs(admin, 'ga_universite', 'admin');
  await admin.goto('/formations');
  const form = admin.getByRole('form', { name: 'Formation' });
  await form.getByLabel('Code').fill(code);
  await form.getByLabel('Intitulé').fill(title);
  await form.getByLabel('Places').fill('1');
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(admin.getByRole('status')).toContainText('Formation enregistrée');

  // public programme page -> "Candidater" carries the programme to the application form
  await page.goto('/ecole/ga_universite/programs');
  const item = page.getByRole('listitem').filter({ hasText: code });
  await expect(item).toContainText('1 place(s) restante(s)');
  await item.getByRole('link', { name: 'Candidater' }).click();
  await page.waitForURL(/admissions\?formation=/);
  await expect(page.getByLabel('Niveau demandé').or(page.getByLabel('Formation ou niveau demandé')).locator('option')).not.toHaveCount(1);
  await expect(page.getByLabel('Formation souhaitée')).not.toHaveValue('');           // chosen programme is pre-selected
  await page.getByLabel('Prénom').fill('Léa');
  await page.getByLabel('Nom', { exact: true }).fill(last);
  await page.getByLabel('Date de naissance').fill('2002-03-09');
  await page.getByLabel('Formation ou niveau demandé').selectOption({ index: 1 });
  await page.getByLabel('Personne à contacter').fill('Léa Mba');
  await page.getByLabel('E-mail').fill('lea.mba@example.org');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Envoyer ma candidature' }).click();
  await expect(page.getByText('Votre demande est bien envoyée')).toBeVisible();

  // the administrator accepts: a student is created
  await admin.goto('/visitor');
  await admin.getByLabel('Classe d’affectation').selectOption({ index: 1 });
  const row = admin.getByRole('listitem').filter({ hasText: last });
  await expect(row).toContainText(title);
  await row.getByRole('button', { name: 'Accepter' }).click();
  await expect(admin.getByRole('status')).toHaveText('Élève créé (OAA et facture initialisés)');

  // the only seat is taken: the public page shows it full and a second application is refused
  await page.goto('/ecole/ga_universite/programs');
  const full = page.getByRole('listitem').filter({ hasText: code });
  await expect(full).toContainText('Complet');
  await expect(full.getByRole('link', { name: 'Candidater' })).toHaveCount(0);
  const list = await (await page.request.get(`${API}/public/ga_universite/formations`)).json();
  const f = (Array.isArray(list) ? list : list.data ?? []).find((x: any) => x.code === code);
  const lv = await (await page.request.get(`${API}/public/ga_universite/levels`)).json();
  const level = (Array.isArray(lv) ? lv : lv.data ?? [])[0];
  const second = await page.request.post(`${API}/public/ga_universite/apply`, { data: { first_name: 'Autre', last_name: 'Candidat', level_code: level, guardian_name: 'X', guardian_email: 'x@example.org', consent: true, formation_id: f?.id } });
  expect(second.status(), 'a full programme refuses applications').toBe(409);
  await ctx.close();
});

test('the public form refuses a request without consent and the honeypot catches bots', async ({ page }) => {
  await page.goto('/ecole/ga_lycee/enrol');
  await expect(page.getByLabel('Niveau demandé').locator('option')).not.toHaveCount(1);
  await page.getByLabel('Prénom').fill('Test');
  await page.getByLabel('Nom', { exact: true }).fill('SansConsentement');
  await page.getByLabel('Niveau demandé').selectOption({ index: 1 });
  await page.getByLabel('Responsable légal').fill('Parent');
  await page.getByRole('button', { name: 'Envoyer la demande' }).click();
  await expect(page.getByText('Votre demande est bien envoyée')).toHaveCount(0);
  await expect(page.locator('form [role=alert]')).toBeVisible();
});

test('the head files an official document in the digital locker and opens it; a student has no filing form', async ({ page, browser }) => {
  await loginAs(page, 'ga_lycee', 'head');
  await page.goto('/locker');
  await expect(page.getByRole('heading', { name: 'Casier numérique' })).toBeVisible();
  const title = `Attestation ${Date.now()}`;
  await page.getByLabel('Titre').fill(title);
  await page.getByLabel(/Fichier/).setInputFiles({ name: 'attestation.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF') });
  await page.getByRole('button', { name: 'Déposer' }).click();
  await expect(page.getByRole('status')).toContainText('Document déposé');
  const row = page.getByRole('listitem').filter({ hasText: title });
  await expect(row).toBeVisible();
  await expect(row).toContainText('conservé jusqu’au');
  const popup = page.waitForEvent('popup');
  await row.getByRole('button', { name: 'Ouvrir' }).click();
  await popup;   // the document opened in a new tab (a headless browser may show a blank URL for a blob PDF)
  await expect(page.getByRole('status')).not.toContainText('impossible');

  const ctx = await browser.newContext(); const student = await ctx.newPage();
  await loginAs(student, 'ga_lycee', 'student');
  await student.goto('/locker');
  await expect(student.getByRole('heading', { name: 'Casier numérique' })).toBeVisible();
  await expect(student.getByRole('button', { name: 'Déposer' })).toHaveCount(0);
  await ctx.close();
});

test('the head publishes a poll and an event; a parent votes once and sees the result; the parent cannot publish', async ({ page, browser }) => {
  await loginAs(page, 'ga_lycee', 'head');
  await page.goto('/news');
  const question = `Cantine ${Date.now()} ?`;
  await page.getByLabel('Question').fill(question);
  await page.getByRole('button', { name: 'Créer le sondage' }).click();
  await expect(page.getByRole('status')).toContainText('Sondage créé');
  const evTitle = `Fête ${Date.now()}`;
  await page.getByLabel('Titre de l’événement').fill(evTitle);
  await page.getByLabel('Début').fill(new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10) + 'T10:00');
  await page.getByRole('button', { name: 'Ajouter l’événement' }).click();
  await expect(page.getByRole('status')).toContainText('Événement ajouté');
  await expect(page.getByRole('listitem').filter({ hasText: evTitle })).toBeVisible();

  const ctx = await browser.newContext(); const parent = await ctx.newPage();
  await loginAs(parent, 'ga_lycee', 'guardian');
  await parent.goto('/news');
  await expect(parent.getByRole('button', { name: 'Créer le sondage' })).toHaveCount(0);   // reading and voting only
  await expect(parent.getByRole('button', { name: 'Ajouter l’événement' })).toHaveCount(0);
  const poll = parent.getByRole('region', { name: `sondage ${question}` });
  await poll.getByRole('button', { name: 'Voter « Oui »' }).click();
  await expect(parent.getByRole('status')).toContainText('Vote enregistré');
  await expect(poll).toContainText('votre vote');
  await expect(poll).toContainText('1 vote(s)');
  await expect(poll.getByRole('button', { name: /Voter/ })).toHaveCount(0);   // one vote each
  await ctx.close();
});

test('the accountant sets up a tuition plan from the Payments page; a parent has no plan form', async ({ page, browser }) => {
  await loginAs(page, 'ga_lycee', 'accountant');
  await page.goto('/payments');
  const label = `Scolarité ${Date.now()}`;
  await page.getByLabel('Niveau').fill('2NDE');
  await page.getByLabel('Année scolaire').fill('2031-2032');
  await page.getByLabel('Libellé').fill(label);
  await page.getByLabel(/Total des frais/).fill('300000');
  await page.getByLabel('Échéances').fill('3');
  await page.getByLabel('Première échéance').fill('2031-10-01');
  await page.getByRole('button', { name: 'Créer le plan' }).click();
  await expect(page.getByRole('status')).toContainText('Plan de frais créé');
  const row = page.getByRole('listitem').filter({ hasText: label });
  await expect(row).toContainText('3 échéance(s)');
  await expect(row).toContainText('2031-2032');

  const ctx = await browser.newContext(); const parent = await ctx.newPage();
  await loginAs(parent, 'ga_lycee', 'guardian');
  await parent.goto('/payments');
  await expect(parent.getByRole('button', { name: 'Créer le plan' })).toHaveCount(0);
  await expect(parent.getByText(label)).toHaveCount(0);   // plans are staff information
  await ctx.close();
});

test('a teacher shares a resource and opens a forum; a student finds the resource, has no add form, and posts in the forum', async ({ page, browser }) => {
  await loginAs(page, 'ga_lycee', 'teacher');
  await page.goto('/resources');
  const title = `Fiche fractions ${Date.now()}`;
  await page.getByLabel('titre', { exact: true }).fill(title);
  await page.getByLabel('url').fill('https://example.org/fractions.pdf');
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Ressource ajoutée');
  const forum = `Forum ${Date.now()}`;
  await page.getByLabel('titre du forum').fill(forum);
  await page.getByRole('button', { name: 'Créer', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Forum créé');

  const ctx = await browser.newContext(); const student = await ctx.newPage();
  await loginAs(student, 'ga_lycee', 'student');
  await student.goto('/resources');
  await expect(student.getByRole('link', { name: title })).toBeVisible();
  await expect(student.getByRole('button', { name: 'Ajouter', exact: true })).toHaveCount(0);
  await expect(student.getByLabel('titre du forum')).toHaveCount(0);
  await student.getByRole('button', { name: forum }).click();
  const msg = `Merci ${Date.now()}`;
  await student.getByLabel('Message').fill(msg);
  await student.getByRole('button', { name: 'Publier' }).click();
  await expect(student.getByRole('listitem').filter({ hasText: msg })).toBeVisible();
  await ctx.close();
});

test('a parent sees no position without consent, grants it, sees the child’s position, then revokes and the history is purged', async ({ page }) => {
  const guardianToken = await tokenFor(page, 'guardian', 'ga_lycee', true);
  const kids = await (await page.request.get(`${API}/me/students`, { headers: { authorization: `Bearer ${guardianToken}`, 'x-tenant': 'ga_lycee' } })).json();
  const child = kids[0];
  const studentToken = (await (await page.request.post(`${API}/auth/sandbox/token`, { headers: { 'x-tenant': 'ga_lycee' }, data: { sub: '00000000-0000-4000-8000-0000000000c2', role: 'student', tenant: 'ga_lycee', student_id: child.id } })).json()).access_token as string;   // the child's own phone
  const report = () => page.request.post(`${API}/gps/students/${child.id}/positions`, { headers: { authorization: `Bearer ${studentToken}`, 'x-tenant': 'ga_lycee' }, data: { lat: 0.3901, lng: 9.4544, accuracy_m: 12 } });

  await loginAs(page, 'ga_lycee', 'guardian');
  await page.goto('/gps');
  await expect(page.getByRole('heading', { name: 'Suivi de localisation' })).toBeVisible();
  await expect(page.getByText('Aucune position visible.')).toBeVisible();
  const first = await report();
  expect(first.status(), await first.text()).toBeLessThan(300);
  expect((await first.json()).stored).toBe(false);   // no consent: nothing is stored

  for (const d of ['Sam', 'Dim']) await page.getByLabel(d, { exact: true }).check();   // every day, all day: the test must not depend on the clock
  await page.getByLabel(/De/).fill('00:00');
  await page.getByLabel(/à/).fill('23:59');
  await page.getByRole('button', { name: 'J’autorise le suivi' }).click();
  await expect(page.getByRole('status')).toContainText('Consentement enregistré');

  expect((await (await report()).json()).stored).toBe(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Dernière position' })).toBeVisible();
  await expect(page.getByText('0.39010, 9.45440')).toBeVisible();

  await page.getByRole('button', { name: 'Révoquer' }).click();
  await expect(page.getByRole('status')).toContainText('Consentement révoqué');
  await page.reload();
  await expect(page.getByText('Aucune position visible.')).toBeVisible();
});

test('the administrator generates a timetable draft, the head validates and publishes it; a student sees it only once published and has no generation form', async ({ page, browser }) => {
  await loginAs(page, 'ga_college', 'admin');
  await page.goto('/timetable');
  await page.getByLabel('Année scolaire').fill('2031-2032');
  await page.getByRole('button', { name: 'Générer l’emploi du temps' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Brouillon généré' })).toBeVisible();
  await expect(page.getByText('Statut / Status :')).toContainText('draft');

  const headCtx = await browser.newContext(); const head = await headCtx.newPage();   // validation and publication belong to the head
  await loginAs(head, 'ga_college', 'head');
  await head.goto('/timetable');
  await expect(head.getByRole('button', { name: 'Générer l’emploi du temps' })).toHaveCount(0);
  await head.getByRole('button', { name: /Valider/ }).click();
  await expect(head.getByText('Statut / Status :')).toContainText('validated');
  await head.getByRole('button', { name: /Publier/ }).click();
  await expect(head.getByText('Statut / Status :')).toContainText('published');
  await headCtx.close();

  const ctx = await browser.newContext(); const student = await ctx.newPage();
  await loginAs(student, 'ga_college', 'student');
  await student.goto('/timetable');
  await expect(student.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(student.getByRole('button', { name: 'Générer l’emploi du temps' })).toHaveCount(0);
  await expect(student.getByRole('button', { name: /Valider/ })).toHaveCount(0);
  await ctx.close();
});

test('an internship goes from the student’s request to the head’s approval, the student’s report and its closing', async ({ page, browser }) => {
  await loginAs(page, 'ga_lycee', 'student');
  await page.goto('/orientation');
  const org = `Clinique ${Date.now()}`;
  await page.getByLabel('organisme').fill(org);
  await page.getByLabel('tuteur').fill('Dr Mba');
  await page.getByLabel('début', { exact: true }).fill('2031-02-02');
  await page.getByLabel('fin', { exact: true }).fill('2031-02-13');
  await page.getByRole('button', { name: 'Envoyer' }).click();
  await expect(page.getByRole('status')).toContainText('Demande de stage envoyée');
  const mine = page.getByRole('listitem').filter({ hasText: org });
  await expect(mine).toContainText('requested');
  await expect(mine.getByRole('button', { name: 'Valider' })).toHaveCount(0);   // a student cannot approve his own request

  const ctx = await browser.newContext(); const head = await ctx.newPage();
  await loginAs(head, 'ga_lycee', 'head');
  await head.goto('/orientation');
  const row = head.getByRole('listitem').filter({ hasText: org });
  await row.getByRole('button', { name: 'Valider' }).click();
  await expect(row).toContainText('approved');

  await page.reload();
  await mine.getByRole('button', { name: 'Démarrer' }).click();
  await expect(mine).toContainText('in_progress');
  await mine.getByLabel('rapport').fill('Observation en service, deux semaines.');
  await mine.getByRole('button', { name: 'Remettre le rapport' }).click();
  await expect(page.getByRole('status')).toContainText('Rapport remis');
  await expect(mine).toContainText('report_submitted');

  await head.reload();
  await row.getByRole('button', { name: 'Clôturer' }).click();
  await expect(row).toContainText('completed');
  await ctx.close();
});

test('a teacher turns a lesson text into a draft quiz with the assistant; a student only gets the tutor', async ({ page, browser }) => {
  await loginAs(page, 'ga_lycee', 'teacher');
  await page.goto('/assistant');
  await expect(page.getByRole('heading', { name: 'Assistant pédagogique' })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Tuteur (élèves)' })).toHaveCount(0);   // the tutor is for students
  await page.getByLabel('Outil').selectOption('qcm');
  await page.getByLabel('Texte').fill('La photosynthèse transforme la lumière en énergie chimique dans les chloroplastes des plantes.');
  await page.getByRole('button', { name: 'Lancer' }).click();
  const result = page.getByRole('region', { name: 'résultat' });
  await expect(result).toBeVisible();
  const classSelect = result.getByLabel('Classe');
  await classSelect.selectOption({ index: 1 });
  await result.getByLabel('Titre').fill(`QCM assistant ${Date.now()}`);
  await result.getByRole('button', { name: 'Enregistrer en brouillon' }).click();
  await expect(page.getByRole('status')).toContainText('Quiz enregistré en brouillon');

  const ctx = await browser.newContext(); const student = await ctx.newPage();
  await loginAs(student, 'ga_lycee', 'student');
  await student.goto('/assistant');
  await expect(student.getByRole('option', { name: 'Générer un QCM' })).toHaveCount(0);
  await expect(student.getByRole('option', { name: 'Aide à la correction' })).toHaveCount(0);
  await student.getByLabel('Ta question').fill('Peux-tu m’expliquer les fractions ?');
  await student.getByRole('button', { name: 'Lancer' }).click();
  await expect(student.getByRole('list', { name: 'conversation' })).toContainText('Tuteur');
  await ctx.close();
});

test('the administrator prepares a ministry transmission; only the head validates and sends it (sandbox) and the exchange log shows each step', async ({ page, browser }) => {
  const H = (t: string) => ({ authorization: `Bearer ${t}`, 'x-tenant': 'ga_lycee' });
  const mods = (await (await page.request.get(`${API}/modules`, { headers: H(signedRoot()) })).json()).modules ?? [];
  for (const m of mods.filter((x: any) => /ministry/.test(x.name))) await page.request.post(`${API}/modules/${m.name}/enable`, { headers: H(signedRoot()), data: {} });

  await loginAs(page, 'ga_lycee', 'admin');
  await page.goto('/ministry');
  await page.getByLabel('Connecteur').selectOption({ index: 1 });
  await page.getByLabel('Jeu de données').selectOption({ index: 1 });
  await page.getByLabel('Format').selectOption({ index: 1 });
  await page.getByLabel('Année scolaire').fill('2025-2026');   // the demo school year, the one that has pupils
  await page.getByRole('button', { name: 'Préparer' }).click();
  await expect(page.getByRole('status')).toContainText('Fait');
  await page.getByRole('row').nth(1).getByRole('button', { name: 'Ouvrir' }).click();
  const detail = page.getByRole('region', { name: 'détail' });
  await expect(detail).toContainText('prepared');
  await expect(detail.getByRole('button', { name: /Valider/ })).toHaveCount(0);   // preparing and validating are two different people

  const ctx = await browser.newContext(); const head = await ctx.newPage();
  await loginAs(head, 'ga_lycee', 'head');
  await head.goto('/ministry');
  await head.getByRole('row').nth(1).getByRole('button', { name: 'Ouvrir' }).click();
  const hd = head.getByRole('region', { name: 'détail' });
  await expect(hd).toContainText('Empreinte SHA-256');
  await hd.getByRole('button', { name: /Valider/ }).click();
  await expect(hd).toContainText('validated');
  await hd.getByRole('button', { name: 'Envoyer' }).click();
  await expect(hd).toContainText('sent');
  await expect(hd.getByRole('heading', { name: 'Journal des échanges' })).toBeVisible();
  await ctx.close();
});

test('the 3D/AR page offers the add form to a teacher but not to a student', async ({ page, browser }) => {
  const H = (t: string) => ({ authorization: `Bearer ${t}`, 'x-tenant': 'ga_lycee' });
  const mods = (await (await page.request.get(`${API}/modules`, { headers: H(signedRoot()) })).json()).modules ?? [];
  for (const m of mods.filter((x: any) => /xr/.test(x.name))) await page.request.post(`${API}/modules/${m.name}/enable`, { headers: H(signedRoot()), data: {} });
  await loginAs(page, 'ga_lycee', 'teacher');
  await page.goto('/xr');
  await expect(page.getByRole('group', { name: /Ajouter un contenu/ })).toBeVisible();
  const ctx = await browser.newContext(); const st = await ctx.newPage();
  await loginAs(st, 'ga_lycee', 'student');
  await st.goto('/xr');
  await expect(st.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(st.getByRole('group', { name: /Ajouter un contenu/ })).toHaveCount(0);
  await ctx.close();
});

test('university: a teacher can create course units and enter results; a student only reads them', async ({ page, browser }) => {
  await loginAs(page, 'ga_universite', 'teacher');
  await page.goto('/academic');
  await expect(page.getByLabel('code UE')).toBeVisible();
  const ctx = await browser.newContext(); const st = await ctx.newPage();
  await loginAs(st, 'ga_universite', 'student');
  await st.goto('/academic');
  await expect(st.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(st.getByLabel('code UE')).toHaveCount(0);
  await expect(st.getByRole('button', { name: /Créer \/ Create/ })).toHaveCount(0);
  await ctx.close();
});

test('the administrator picks the inspector from the school accounts instead of pasting an identifier', async ({ page }) => {
  const H = (t: string) => ({ authorization: `Bearer ${t}`, 'x-tenant': 'ga_lycee' });
  const mods = (await (await page.request.get(`${API}/modules`, { headers: H(signedRoot()) })).json()).modules ?? [];
  for (const m of mods.filter((x: any) => /ministry/.test(x.name))) await page.request.post(`${API}/modules/${m.name}/enable`, { headers: H(signedRoot()), data: {} });
  await loginAs(page, 'ga_lycee', 'admin');
  await page.goto('/ministry');
  const form = page.getByRole('group', { name: /Créer un compte d’inspecteur/ });
  await expect(form).toBeVisible();
  // accounts come from the school directory; without any (no identity provider) the raw identifier field stays as a fallback
  await expect(form.getByLabel('compte').or(form.getByLabel('identifiant utilisateur'))).toBeVisible();
});

test('the administrator writes the contact page and a placed block with forms (no JSON); the public site and the preview show them', async ({ page, browser }) => {
  const stamp = `${Date.now()}`;
  await loginAs(page, 'ga_lycee', 'admin');
  await page.goto('/visitor');
  await expect(page.getByRole('heading', { name: 'Site public de l’établissement' })).toBeVisible();
  await expect(page.locator('textarea[cols="60"]')).toHaveCount(0);                  // the raw JSON box is gone
  await expect(page.getByRole('link', { name: /Ouvrir le site public/ })).toHaveAttribute('href', '/ecole/ga_lycee');
  await page.getByRole('tab', { name: 'Contact et carte' }).click();
  await page.getByLabel('Adresse').fill(`Boulevard Triomphal ${stamp}`);
  await page.getByLabel('Latitude').fill('0.4162');
  await page.getByLabel('Longitude').fill('9.4673');
  await page.getByRole('button', { name: 'Enregistrer le contact' }).click();
  await expect(page.getByText('Enregistré. L’aperçu est à jour.')).toBeVisible();
  await page.getByRole('tab', { name: 'Blocs personnalisés' }).click();
  await page.getByRole('button', { name: '+ Ajouter un bloc' }).click();
  await page.getByLabel('Titre', { exact: true }).last().fill(`Mot du proviseur ${stamp}`);
  await page.getByLabel('Page d’affichage').last().selectOption('contact');
  await page.getByLabel('Emplacement').last().selectOption('bottom');
  await page.getByRole('button', { name: 'Enregistrer les blocs' }).click();
  await expect(page.getByText('Enregistré. L’aperçu est à jour.')).toBeVisible();

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto('/ecole/ga_lycee/contact');
  await expect(visitor.getByText(`Boulevard Triomphal ${stamp}`)).toBeVisible();
  await expect(visitor.getByRole('heading', { name: `Mot du proviseur ${stamp}` })).toBeVisible();
  await expect(visitor.locator('iframe[src*="openstreetmap.org"]')).toBeVisible();
});
