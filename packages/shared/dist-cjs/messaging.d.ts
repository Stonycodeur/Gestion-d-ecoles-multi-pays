export type PartyRole = 'head' | 'tenant_super_admin' | 'admin' | 'teacher' | 'education_assistant' | 'accountant' | 'student' | 'guardian';
export interface Party {
    userId: string;
    role: PartyRole;
    classIds?: string[];
    childIds?: string[];
    childClassIds?: string[];
    studentId?: string;
}
export interface MessagingOptions {
    allowStudentPeers: boolean;
}
export declare function canMessage(from: Party, to: Party, opt?: MessagingOptions): boolean;
/** Every other member of a thread must be reachable by the creator. Returns the refused user ids. */
export declare function refusedRecipients(creator: Party, members: Party[], opt?: MessagingOptions): string[];
