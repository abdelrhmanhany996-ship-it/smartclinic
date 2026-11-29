const COMMON = new Set(['password', 'password1', 'password123', '1234567890', 'qwertyuiop', 'admin12345', 'demo@123', 'welcome123', 'letmein123', 'iloveyou123']);
/** Returns an error message, or null when the password is acceptable. */
export function passwordProblem(p: string): string | null {
  if (p.length < 10) return 'Password must be at least 10 characters';
  if (p.length > 128) return 'Password is too long';
  if (!/[A-Za-z؀-ۿ]/.test(p) || !/\d/.test(p)) return 'Password must contain letters and numbers';
  if (COMMON.has(p.toLowerCase())) return 'Password is too common';
  return null;
}
