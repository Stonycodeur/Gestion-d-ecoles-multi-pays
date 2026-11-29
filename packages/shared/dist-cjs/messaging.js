"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.canMessage = canMessage;
exports.refusedRecipients = refusedRecipients;
const DIRECTION = ['head', 'tenant_super_admin'];
const inter = (a, b) => !!a && !!b && a.some((x) => b.includes(x));
function canMessage(from, to, opt = { allowStudentPeers: false }) {
    if (from.userId === to.userId)
        return false;
    if (DIRECTION.includes(from.role) || from.role === 'admin')
        return true; // direction writes to everyone
    switch (from.role) {
        case 'guardian':
            if (to.role === 'student')
                return !!to.studentId && !!from.childIds?.includes(to.studentId); // own child
            if (to.role === 'teacher')
                return inter(from.childClassIds, to.classIds); // teachers of own children
            return DIRECTION.includes(to.role); // direction
        case 'teacher':
            if (to.role === 'student')
                return inter(from.classIds, to.classIds); // own classes
            if (to.role === 'guardian')
                return inter(from.classIds, to.childClassIds); // parents of own students
            return DIRECTION.includes(to.role);
        case 'student':
            if (to.role === 'teacher')
                return inter(from.classIds, to.classIds); // own teachers
            if (to.role === 'student')
                return opt.allowStudentPeers && inter(from.classIds, to.classIds); // classmates (option)
            return false;
        case 'education_assistant':
            return ['student', 'guardian', 'teacher', ...DIRECTION].includes(to.role);
        case 'accountant':
            return to.role === 'guardian' || DIRECTION.includes(to.role); // billing questions
        default:
            return false;
    }
}
/** Every other member of a thread must be reachable by the creator. Returns the refused user ids. */
function refusedRecipients(creator, members, opt) {
    return members.filter((m) => m.userId !== creator.userId && !canMessage(creator, m, opt)).map((m) => m.userId);
}
