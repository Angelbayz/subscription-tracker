import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authCallbackError } from '../src/auth.js';

test('OAuth cancellation and failures have readable messages without displaying provider text', () => {
  assert.match(authCallbackError('https://example.com/#error=access_denied&error_description=Private-provider-details'), /canceled or denied/);
  assert.match(authCallbackError('https://example.com/?error=server_error&error_description=Private-provider-details'), /complete sign-in/);
  assert.doesNotMatch(authCallbackError('https://example.com/?error=server_error&error_description=Private-provider-details'), /Private-provider/);
  assert.match(authCallbackError('https://example.com/#error=access_denied&error_code=otp_expired'), /canceled or denied/);
});

test('normal pages and successful OAuth callbacks do not show an error', () => {
  assert.equal(authCallbackError('https://example.com/'), '');
  assert.equal(authCallbackError('https://example.com/#access_token=test&refresh_token=test'), '');
  assert.equal(authCallbackError('not-a-url'), '');
});
