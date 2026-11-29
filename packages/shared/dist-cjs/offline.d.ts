/** Offline sync rules shared by the PWA and the mobile app (spec 12.4). The Dart client mirrors these tables (see apps/mobile/lib/core/offline_queue.dart). */
export type ReplayVerdict = 'done' | 'retry' | 'conflict';
/** What to do with a queued write after the server answered `status` (0 = no answer). Only definitive refusals reach the conflict journal. */
export declare function classifyReplay(status: number): ReplayVerdict;
export type SyncKind = 'grade' | 'absence' | 'lesson' | 'message' | 'other';
export type Resolution = 'client' | 'server' | 'merge';
/** Conflict policy per data type: who wins when the record changed on the server while the user was offline. */
export declare function resolveConflict(kind: SyncKind, ctx: {
    role: string;
    clientAt: string;
    serverUpdatedAt: string;
}): Resolution;
/** Merge two attendance marks for the same student and slot. */
export declare function mergeAttendance(a: 'absence' | 'late', b: 'absence' | 'late'): 'absence' | 'late';
/** Replay order: higher priority first (teacher grades), arrival order inside a priority. */
export declare function replayOrder<T extends {
    priority?: number;
}>(ops: T[]): T[];
