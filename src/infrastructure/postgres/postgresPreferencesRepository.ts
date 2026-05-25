import type { Pool } from 'pg';
import type { PreferencesRepository } from '../../domain/preferencesRepository';
import {
  Channel,
  DefaultPreference,
  EvaluationRequest,
  GlobalPolicy,
  NotificationType,
  QuietHours,
  UpdatePreferenceItem,
  UserPreference,
  UserQuietHours
} from '../../domain/types';

type DefaultPreferenceRow = {
  notification_type: NotificationType;
  channel: Channel;
  enabled: boolean;
  updated_at: Date;
};

type UserPreferenceRow = DefaultPreferenceRow & {
  user_id: string;
};

type QuietHoursRow = {
  user_id: string;
  enabled: boolean;
  start_time: string;
  end_time: string;
  timezone: string;
  updated_at: Date;
};

type GlobalPolicyRow = {
  policy_id: string;
  notification_type: NotificationType | null;
  channel: Channel | null;
  region: string | null;
  effect: 'deny';
  active: boolean;
  reason: GlobalPolicy['reason'];
  description: string | null;
  created_at: Date;
  updated_at: Date;
};

export class PostgresPreferencesRepository implements PreferencesRepository {
  constructor(private readonly pool: Pool) {}

  async listDefaultPreferences(): Promise<DefaultPreference[]> {
    const result = await this.pool.query<DefaultPreferenceRow>(
      `SELECT notification_type, channel, enabled, updated_at
       FROM default_preferences
       ORDER BY notification_type, channel`
    );

    return result.rows.map(mapDefaultPreference);
  }

  async listUserPreferences(userId: string): Promise<UserPreference[]> {
    const result = await this.pool.query<UserPreferenceRow>(
      `SELECT user_id, notification_type, channel, enabled, updated_at
       FROM user_preferences
       WHERE user_id = $1
       ORDER BY notification_type, channel`,
      [userId]
    );

    return result.rows.map(mapUserPreference);
  }

  async setUserPreference(userId: string, preference: UpdatePreferenceItem): Promise<UserPreference> {
    const result = await this.pool.query<UserPreferenceRow>(
      `INSERT INTO user_preferences (user_id, notification_type, channel, enabled)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, notification_type, channel)
       DO UPDATE SET
         enabled = EXCLUDED.enabled,
         updated_at = CASE
           WHEN user_preferences.enabled IS DISTINCT FROM EXCLUDED.enabled THEN now()
           ELSE user_preferences.updated_at
         END
       RETURNING user_id, notification_type, channel, enabled, updated_at`,
      [userId, preference.notificationType, preference.channel, preference.enabled]
    );

    return mapUserPreference(result.rows[0]);
  }

  async getQuietHours(userId: string): Promise<UserQuietHours | null> {
    const result = await this.pool.query<QuietHoursRow>(
      `SELECT user_id, enabled, start_time::text, end_time::text, timezone, updated_at
       FROM user_quiet_hours
       WHERE user_id = $1`,
      [userId]
    );

    return result.rows[0] ? mapQuietHours(result.rows[0]) : null;
  }

  async setQuietHours(userId: string, quietHours: QuietHours): Promise<UserQuietHours> {
    const result = await this.pool.query<QuietHoursRow>(
      `INSERT INTO user_quiet_hours (user_id, enabled, start_time, end_time, timezone)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id)
       DO UPDATE SET
         enabled = EXCLUDED.enabled,
         start_time = EXCLUDED.start_time,
         end_time = EXCLUDED.end_time,
         timezone = EXCLUDED.timezone,
         updated_at = CASE
           WHEN user_quiet_hours.enabled IS DISTINCT FROM EXCLUDED.enabled
             OR user_quiet_hours.start_time IS DISTINCT FROM EXCLUDED.start_time
             OR user_quiet_hours.end_time IS DISTINCT FROM EXCLUDED.end_time
             OR user_quiet_hours.timezone IS DISTINCT FROM EXCLUDED.timezone THEN now()
           ELSE user_quiet_hours.updated_at
         END
       RETURNING user_id, enabled, start_time::text, end_time::text, timezone, updated_at`,
      [userId, quietHours.enabled, quietHours.start, quietHours.end, quietHours.timezone]
    );

    return mapQuietHours(result.rows[0]);
  }

  async findMatchingGlobalPolicy(request: EvaluationRequest): Promise<GlobalPolicy | null> {
    const result = await this.pool.query<GlobalPolicyRow>(
      `SELECT policy_id, notification_type, channel, region, effect, active, reason, description, created_at, updated_at
       FROM global_policies
       WHERE active = true
         AND effect = 'deny'
         AND (notification_type IS NULL OR notification_type = $1)
         AND (channel IS NULL OR channel = $2)
         AND (region IS NULL OR region = $3 OR region = '*' OR region = 'GLOBAL')
       ORDER BY
         (CASE WHEN notification_type IS NULL THEN 0 ELSE 1 END
          + CASE WHEN channel IS NULL THEN 0 ELSE 1 END
          + CASE WHEN region IS NULL OR region IN ('*', 'GLOBAL') THEN 0 ELSE 1 END) DESC,
         updated_at DESC
       LIMIT 1`,
      [request.notificationType, request.channel, request.region]
    );

    return result.rows[0] ? mapGlobalPolicy(result.rows[0]) : null;
  }
}

function mapDefaultPreference(row: DefaultPreferenceRow): DefaultPreference {
  return {
    notificationType: row.notification_type,
    channel: row.channel,
    enabled: row.enabled,
    updatedAt: row.updated_at
  };
}

function mapUserPreference(row: UserPreferenceRow): UserPreference {
  return {
    userId: row.user_id,
    notificationType: row.notification_type,
    channel: row.channel,
    enabled: row.enabled,
    updatedAt: row.updated_at
  };
}

function mapQuietHours(row: QuietHoursRow): UserQuietHours {
  return {
    userId: row.user_id,
    enabled: row.enabled,
    start: normalizePostgresTime(row.start_time),
    end: normalizePostgresTime(row.end_time),
    timezone: row.timezone,
    updatedAt: row.updated_at
  };
}

function mapGlobalPolicy(row: GlobalPolicyRow): GlobalPolicy {
  return {
    id: row.policy_id,
    notificationType: row.notification_type,
    channel: row.channel,
    region: row.region,
    effect: row.effect,
    active: row.active,
    reason: row.reason,
    description: row.description,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function normalizePostgresTime(value: string): string {
  return value.slice(0, 5);
}
