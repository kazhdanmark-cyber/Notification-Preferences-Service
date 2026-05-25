CREATE TABLE IF NOT EXISTS schema_migrations (
  version text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS default_preferences (
  notification_type text NOT NULL,
  channel text NOT NULL,
  enabled boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (notification_type, channel)
);

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id text NOT NULL,
  notification_type text NOT NULL,
  channel text NOT NULL,
  enabled boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, notification_type, channel)
);

CREATE TABLE IF NOT EXISTS user_quiet_hours (
  user_id text PRIMARY KEY,
  enabled boolean NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  timezone text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS global_policies (
  policy_id text PRIMARY KEY,
  notification_type text,
  channel text,
  region text,
  effect text NOT NULL CHECK (effect = 'deny'),
  active boolean NOT NULL DEFAULT true,
  reason text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_preferences_user_id
  ON user_preferences (user_id);

CREATE INDEX IF NOT EXISTS idx_global_policies_lookup
  ON global_policies (active, effect, notification_type, channel, region);

INSERT INTO default_preferences (notification_type, channel, enabled)
VALUES
  ('transactional_email', 'email', true),
  ('marketing_email', 'email', false),
  ('transactional_sms', 'sms', true),
  ('marketing_sms', 'sms', true),
  ('transactional_push', 'push', true),
  ('marketing_push', 'push', true),
  ('messenger_digest', 'messenger', true)
ON CONFLICT (notification_type, channel)
DO UPDATE SET
  enabled = EXCLUDED.enabled,
  updated_at = CASE
    WHEN default_preferences.enabled IS DISTINCT FROM EXCLUDED.enabled THEN now()
    ELSE default_preferences.updated_at
  END;

INSERT INTO global_policies (policy_id, notification_type, channel, region, effect, active, reason, description)
VALUES (
  'deny-marketing-sms-eu',
  'marketing_sms',
  'sms',
  'EU',
  'deny',
  true,
  'blocked_by_global_policy',
  'Marketing SMS is disabled in EU region by global policy.'
)
ON CONFLICT (policy_id)
DO UPDATE SET
  notification_type = EXCLUDED.notification_type,
  channel = EXCLUDED.channel,
  region = EXCLUDED.region,
  effect = EXCLUDED.effect,
  active = EXCLUDED.active,
  reason = EXCLUDED.reason,
  description = EXCLUDED.description,
  updated_at = CASE
    WHEN global_policies.notification_type IS DISTINCT FROM EXCLUDED.notification_type
      OR global_policies.channel IS DISTINCT FROM EXCLUDED.channel
      OR global_policies.region IS DISTINCT FROM EXCLUDED.region
      OR global_policies.effect IS DISTINCT FROM EXCLUDED.effect
      OR global_policies.active IS DISTINCT FROM EXCLUDED.active
      OR global_policies.reason IS DISTINCT FROM EXCLUDED.reason
      OR global_policies.description IS DISTINCT FROM EXCLUDED.description THEN now()
    ELSE global_policies.updated_at
  END;
