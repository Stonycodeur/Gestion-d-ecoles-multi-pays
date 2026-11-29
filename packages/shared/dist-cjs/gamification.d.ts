export interface LevelDef {
    code: string;
    min_xp: number;
    label_fr: string;
    label_en: string;
}
export declare const DEFAULT_LEVELS: LevelDef[];
export declare function levelFor(xp: number, levels?: LevelDef[]): {
    level: LevelDef;
    next: LevelDef;
    progressPct: number;
    xpToNext: number;
};
export type XpSource = 'homework' | 'quiz' | 'participation' | 'challenge' | 'game' | 'boss' | 'exam';
export interface XpRules {
    homework: number;
    participation: number;
    quizBase: number;
    quizPerfectBonus: number;
    challenge: number;
    game: number;
    boss: number;
    examBase: number;
}
export declare const DEFAULT_XP_RULES: XpRules;
/** XP for one activity. Score-based sources scale with the score (0-100). */
export declare function xpFor(source: XpSource, score100: number | null, r?: XpRules): number;
export interface BadgeDef {
    code: string;
    name_fr: string;
    name_en: string;
    rule: {
        metric: 'perfect_quizzes' | 'attendance_streak_days' | 'quiz_count_avg' | 'total_xp' | 'bosses_defeated';
        threshold: number;
        minAvg?: number;
    };
}
export declare const DEFAULT_BADGES: BadgeDef[];
export interface StudentStats {
    perfectQuizzes: number;
    attendanceStreakDays: number;
    quizCount: number;
    quizAvg: number;
    totalXp: number;
    bossesDefeated: number;
}
export declare function evaluateBadges(stats: StudentStats, earned: string[], defs?: BadgeDef[]): BadgeDef[];
export type GameType = 'memory' | 'image_quiz' | 'puzzle' | 'word_race' | 'timed_quiz' | 'kahoot' | 'role_play' | 'escape_game' | 'simulation' | 'debate' | 'strategy' | 'advanced_mcq' | 'case_study' | 'pro_simulation' | 'academic_role_play';
export declare const GAME_TYPES_BY_LEVEL: Record<'primary' | 'college' | 'lycee' | 'university', GameType[]>;
export type ExamMode = 'qcm' | 'escape_game' | 'team_quiz' | 'boss';
export interface Question {
    id: string;
    prompt: string;
    choices: string[];
    correct: number;
    points: number;
}
/** Deterministic seeded shuffle (mulberry32) so each attempt gets its own order that the server can reproduce. */
export declare function seededShuffle<T>(items: T[], seed: string): T[];
/** Questions as served to the student: shuffled order and choices, correct answers removed. Each choice keeps its original index. */
export declare function presentQuestions(qs: Question[], seed: string): {
    id: string;
    prompt: string;
    points: number;
    choices: {
        text: string;
        orig: number;
    }[];
}[];
export interface TimingCheck {
    ok: boolean;
    flags: string[];
}
/** Anti-cheat: refuses submissions after the time limit (plus a small network grace) and flags implausibly fast answering. */
export declare function checkTiming(startedAtMs: number, submittedAtMs: number, limitSec: number | null, questionCount: number, graceSec?: number, minSecPerQuestion?: number): TimingCheck;
export interface ExamResult {
    score100: number;
    earned: number;
    total: number;
    correctCount: number;
    escaped?: boolean;
    bossDefeated?: boolean;
    perfect: boolean;
}
/** answers: question id -> chosen ORIGINAL choice index (arrays of attempts for escape games). Unanswered counts as wrong. */
export declare function scoreExam(mode: ExamMode, qs: Question[], answers: Record<string, number | number[]>, opts?: {
    maxAttempts?: number;
    bossThreshold?: number;
}): ExamResult;
export interface ChallengeDef {
    code: string;
    kind: 'individual' | 'group';
    metric: 'xp' | 'quizzes' | 'homework';
    target: number;
}
export declare function challengeProgress(c: ChallengeDef, total: number): {
    done: boolean;
    pct: number;
};
/** Competition ranking by points, ties share the rank (1, 2, 2, 4). */
export declare function leaderboard<T extends {
    id: string;
    points: number;
}>(rows: T[], limit?: number): (T & {
    rank: number;
})[];
export declare const teamPoints: (members: number[]) => number;
export interface GameResult {
    kind: 'quiz' | 'game' | 'group_challenge' | 'individual_challenge' | 'exam' | 'boss';
    score100: number;
}
/** Table 8.4: individual games and challenges -> adaptability; group challenges -> social contribution; subject quizzes -> academic. */
export declare function oaaFeedFromGamification(results: GameResult[]): {
    quizAvg: number | null;
    individualGameAvg: number | null;
    groupChallengeAvg: number | null;
};
