import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { env } from './env.js';

export const supabaseAdmin: SupabaseClient = createClient(
  env.SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

function ensureFirebaseAdmin(): boolean {
  if (getApps().length > 0) return true;
  try {
    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
      initializeApp({ credential: cert(serviceAccount) });
      return true;
    }
    if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      initializeApp();
      return true;
    }
    if (process.env.FIREBASE_PROJECT_ID) {
      initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID });
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export interface VerifiedFirebaseProfile {
  id: string;
  firebase_uid: string;
  email: string;
  username?: string;
}

export async function verifyFirebaseToken(token: string): Promise<VerifiedFirebaseProfile | null> {
  if (!token || !ensureFirebaseAdmin()) return null;
  try {
    const decoded = await getAuth().verifyIdToken(token);
    const fbUid = decoded.uid;
    const email = decoded.email || `${fbUid}@firebase.local`;

    if (!env.isSupabaseConfigured) {
      return { id: fbUid, firebase_uid: fbUid, email };
    }

    const { data: existing } = await supabaseAdmin
      .from('profiles')
      .select('id, username, email')
      .eq('firebase_uid', fbUid)
      .maybeSingle();

    if (existing) {
      return {
        id: existing.id,
        firebase_uid: fbUid,
        email: existing.email,
        username: existing.username,
      };
    }

    const base = (email.split('@')[0] || 'user').toLowerCase().replace(/[^a-z0-9_]/g, '');
    const username = base.length >= 3 ? base.slice(0, 24) : `user_${fbUid.slice(0, 8).toLowerCase()}`;

    const { data: created } = await supabaseAdmin
      .from('profiles')
      .insert({
        firebase_uid: fbUid,
        username,
        full_name: decoded.name || '',
        email,
        avatar_url: decoded.picture || null,
      })
      .select('id, username, email')
      .single();

    if (!created) return null;
    return {
      id: created.id,
      firebase_uid: fbUid,
      email: created.email,
      username: created.username,
    };
  } catch {
    return null;
  }
}
