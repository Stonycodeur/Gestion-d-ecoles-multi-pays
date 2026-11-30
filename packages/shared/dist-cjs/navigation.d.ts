import type { SchoolType } from './oaa-axes.ts';
export declare const SCHOOL_TYPES: SchoolType[];
type L2 = {
    fr: string;
    en: string;
};
/** What a school calls things, by level. Data, so a school can adapt it and a new level needs no code. */
export interface Vocabulary {
    student: L2;
    students: L2;
    teacher: L2;
    teachers: L2;
    head: L2;
    class: L2;
    classes: L2;
    period: L2;
    subjects: L2;
    guardian: L2;
}
export interface SchoolProfile {
    type: SchoolType;
    label: L2;
    vocabulary: Vocabulary;
    hidden: string[];
    publicSections: string[];
    homeWidgets: string[];
    modules: string[];
}
export declare const SCHOOL_PROFILES: Record<SchoolType, SchoolProfile>;
export declare const profileOf: (t: string) => SchoolProfile;
export interface NavEntry {
    href: string;
    icon: string;
    group: 'teach' | 'school' | 'comm' | 'progress' | 'finance' | 'eco' | 'admin';
    label: L2;
    desc: L2;
    perms: string[];
    module?: string;
    types?: SchoolType[];
    byType?: Partial<Record<SchoolType, {
        label?: L2;
        desc?: L2;
    }>>;
}
export declare const NAV_GROUPS: Record<NavEntry['group'], L2>;
export declare const NAV_CATALOG: NavEntry[];
export interface NavContext {
    roles: string[];
    isRoot?: boolean;
    schoolType: string;
    modules: string[];
    has?: (perm: string) => boolean;
    hidden?: string[];
    shown?: string[];
}
export interface NavItemOut {
    href: string;
    icon: string;
    label: L2;
    desc: L2;
}
export interface NavGroupOut {
    key: NavEntry['group'];
    title: L2;
    items: NavItemOut[];
}
/** Pages the person may open in this school: right held, module enabled, level concerned, not hidden by the school. Nothing else is listed. */
export declare function visibleNav(c: NavContext): NavGroupOut[];
/** Pages a school can switch off or on (the settings screen offers exactly these). */
export declare const TOGGLEABLE_PAGES: string[];
export {};
