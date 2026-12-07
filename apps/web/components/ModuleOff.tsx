import Link from 'next/link';

/** Shown instead of a raw 403 when a school has not switched a module on: says what to do and where. */
export const isModuleOff = (error?: string) => /not enabled for this school/i.test(error ?? '');

export default function ModuleOff({ what }: { what: string }) {
  return (
    <section aria-label="module non activé" className="card">
      <h2>Module non activé pour cette école</h2>
      <p>{what} n’est pas activé dans cette école. Un administrateur (ou le Super-Admin racine) peut l’activer dans <Link href="/school/settings">Paramètres de l’école › Modules</Link>.</p>
    </section>
  );
}
