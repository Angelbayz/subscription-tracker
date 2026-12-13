import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const isPlaceholder = !url || !key || url.includes('your-project') || key.includes('your-publishable');
let client = null;
let configurationError = '';

if (!isPlaceholder) {
  try {
    if (key.startsWith('sb_secret_')) throw new Error('Use a Supabase publishable key in the browser, never a secret key.');
    if (key.startsWith('eyJ')) {
      const payload = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (payload.role !== 'anon') throw new Error('Use the anon or publishable key for VITE_SUPABASE_PUBLISHABLE_KEY.');
    }
    client = createClient(url, key);
  } catch (error) {
    configurationError = error.message;
  }
}

export { client, configurationError };
