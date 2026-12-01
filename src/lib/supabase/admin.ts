import { createClient } from '@supabase/supabase-js';
import { publicEnv, serverEnv } from '@/lib/env';

// САМО СЪРВЪР. Клиент с secret/service_role ключ — заобикаля RLS.
// Ползва се само за: генериране на auth линкове и convert_guest_to_member.
export function createAdminClient() {
  return createClient(publicEnv.supabaseUrl(), serverEnv.supabaseSecretKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
