import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getTrialState } from '@/lib/trial.server';
import { jsonError } from '@/lib/http';

// GET /api/trial/status → { status: 'active_trial' | 'ai_limit_reached' | 'trial_expired' | 'member', ... }
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return jsonError(401, 'no_session', 'Няма активна сесия.');
  return NextResponse.json(await getTrialState(supabase, user));
}
