import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL =
  process.env.REACT_APP_SUPABASE_URL ||
  'https://tbaqzcxftntsaoxjhvzw.supabase.co';
const SUPABASE_ANON_KEY = process.env.REACT_APP_SUPABASE_ANON_KEY || '';

const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
export default authClient;
