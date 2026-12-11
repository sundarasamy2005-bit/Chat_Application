import { supabaseAdmin } from '../config/supabase.js';
import { logger } from '../config/logger.js';
import { env } from '../config/env.js';

export async function recordAuditLog(params: {
  actorId?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  logger.info({ audit: params }, `Audit: ${params.action}`);
  if (!env.isSupabaseConfigured) return;

  try {
    await supabaseAdmin.from('audit_logs').insert({
      actor_id: params.actorId ?? null,
      action: params.action,
      target_type: params.targetType,
      target_id: params.targetId ?? null,
      metadata: params.metadata ?? {},
    });
  } catch (err) {
    logger.warn({ err }, 'Failed to persist audit log');
  }
}
