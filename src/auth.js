// Show a useful message when an OAuth provider redirects back with an error.
// Do not render the provider's raw error_description from the URL.
export function authCallbackError(href) {
  let url;
  try { url = new URL(href); } catch { return ''; }
  const query = url.searchParams;
  const fragment = new URLSearchParams(url.hash.slice(1));
  const error = query.get('error') || fragment.get('error');
  const code = query.get('error_code') || fragment.get('error_code');
  if (!error && !code) return '';
  if (error === 'access_denied' || code === 'access_denied') {
    return 'Sign-in was canceled or denied. You can try Google again or sign in with email.';
  }
  if (code === 'otp_expired') return 'This sign-in link has expired. Request a new link and try again.';
  return 'We couldn’t complete sign-in. Please try again or sign in with email.';
}
