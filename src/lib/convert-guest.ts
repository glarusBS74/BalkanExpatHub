import { createAdminClient } from '@/lib/supabase/admin';

export interface ConversionResult {
  status: 'converted' | 'already_converted';
  organizations?: number;
  memberships?: number;
  entries?: number;
}

// Прехвърля гост данните към постоянния акаунт (SQL функцията от ЕТАП 1).
// Вика се САМО след като сървърът е проверил:
//   1) guestId идва от валидна гост сесия или подписан гост токен;
//   2) newUserId е току-що удостовереният потребител.
export async function convertGuestToMember(guestId: string, newUserId: string): Promise<ConversionResult> {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc('convert_guest_to_member', {
    p_guest_user_id: guestId,
    p_new_user_id: newUserId,
  });
  if (error) throw new Error(`convert_guest_to_member failed: ${error.message}`);
  return data as ConversionResult;
}
