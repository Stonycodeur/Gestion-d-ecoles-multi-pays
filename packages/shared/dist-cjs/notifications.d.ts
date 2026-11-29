export type NotificationType = 'grade.published' | 'absence.recorded' | 'schedule.published' | 'schedule.substitution' | 'message.new' | 'news.published' | 'payment.confirmed' | 'payment.reminder' | 'invoice.issued' | 'gps.alert' | 'oaa.warning' | 'ai.risk' | 'internship.update' | 'application.received' | 'ministry.update' | 'account.erasure' | 'life.sanction' | 'life.infirmary' | 'life.loan_overdue';
export type Lang = 'fr' | 'en' | 'ar';
export declare function buildNotification(type: NotificationType, lang: Lang, params?: Record<string, string>): {
    title: string;
    body: string;
};
/** Notifications that are also sent outside the app (spec 6.8, 9.2: absences and payment reminders by SMS, e-mail and push). Everything else stays in-app and push. */
export type ExternalChannel = 'sms' | 'email';
export declare const EXTERNAL_CHANNELS: Partial<Record<NotificationType, ExternalChannel[]>>;
/** Channels actually used for one recipient: the type's channels, minus those the person switched off, minus those without a contact. */
export declare function externalChannelsFor(type: NotificationType, prefs: {
    sms: boolean;
    email: boolean;
}, contact: {
    phone?: string | null;
    email?: string | null;
}): ExternalChannel[];
/** SMS text: one segment, no markup. */
export declare function smsText(title: string, body: string): string;
