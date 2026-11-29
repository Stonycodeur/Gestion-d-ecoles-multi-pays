'use client';
import { useEffect, useState } from 'react';
import { api } from './api';

/** The school's current school year (from the school's own calendar, never computed in the browser). Empty until loaded. */
export function useSchoolYear(): string {
  const [y, setY] = useState('');
  useEffect(() => { let on = true; api('/school/years/current').then((r) => { if (on && r.ok && r.data?.label) setY(r.data.label); }); return () => { on = false; }; }, []);
  return y;
}
