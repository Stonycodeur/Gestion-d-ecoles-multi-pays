/** Human labels for permission codes and their groups, French and English. The code stays the technical key; screens show the label in the language chosen. */
export type LabelLang = 'fr' | 'en';
export declare const PERMISSION_GROUPS: Record<string, {
    fr: string;
    en: string;
}>;
export declare function permissionLabel(code: string, lang: LabelLang): string;
export declare function permissionGroupLabel(group: string, lang: LabelLang): string;
