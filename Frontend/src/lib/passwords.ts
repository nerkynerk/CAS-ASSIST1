/** Shared password rule for registration, reset and change: 8+ characters with letters and numbers. */
export function passwordProblem(password: string, confirm: string): string | null {
  if (password.length < 8) return 'Use at least 8 characters.';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'Use both letters and numbers.';
  if (password !== confirm) return 'The two passwords do not match.';
  return null;
}
