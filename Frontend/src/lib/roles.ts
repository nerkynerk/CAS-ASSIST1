/** Plural audience names for running text and filters ("For students, faculty and CAS staff"). */
const AUDIENCE_LABEL: Record<string, string> = {
  student: 'Students',
  faculty: 'Faculty',
  staff: 'CAS staff',
  super_admin: 'Administrators',
};

export function audienceLabel(role: string) {
  return AUDIENCE_LABEL[role] ?? role.replace(/_/g, ' ');
}

/** Who an announcement is for, as it reads after "For". The composer stores every role for "everyone". */
export function audienceSummary(roles: readonly string[]) {
  if (roles.length >= 3) return 'everyone';
  return roles.map(role => { const label = audienceLabel(role); return label.startsWith('CAS') ? label : label.toLowerCase(); }).join(' and ');
}

/**
 * The CAS assistant serves students (paper Table 3.1). Super administrators can
 * also use it to check answers while maintaining the knowledge base.
 */
export function canUseAssistant(role: string | null | undefined) {
  return role === 'student' || role === 'super_admin';
}
