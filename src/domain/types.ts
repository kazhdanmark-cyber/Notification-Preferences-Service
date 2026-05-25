export const channels = ['email', 'sms', 'messenger', 'push'] as const;
export type Channel = (typeof channels)[number];

export const notificationTypes = [
  'transactional_email',
  'marketing_email',
  'transactional_sms',
  'marketing_sms',
  'transactional_push',
  'marketing_push',
  'messenger_digest'
] as const;
export type NotificationType = (typeof notificationTypes)[number];

export type Region = string;

export const decisions = ['allow', 'deny'] as const;
export type Decision = (typeof decisions)[number];

export const decisionReasons = [
  'allowed',
  'blocked_by_global_policy',
  'blocked_by_quiet_hours',
  'disabled_by_user',
  'disabled_by_default',
  'no_preference_configured'
] as const;
export type DecisionReason = (typeof decisionReasons)[number];

export type PreferenceSource = 'default' | 'user';

export type PreferenceKey = {
  notificationType: NotificationType;
  channel: Channel;
};

export type DefaultPreference = PreferenceKey & {
  enabled: boolean;
  updatedAt?: Date;
};

export type UserPreference = PreferenceKey & {
  userId: string;
  enabled: boolean;
  updatedAt?: Date;
};

export type PreferenceView = PreferenceKey & {
  enabled: boolean;
  source: PreferenceSource;
};

export type QuietHours = {
  enabled: boolean;
  start: string;
  end: string;
  timezone: string;
  updatedAt?: Date;
};

export type UserQuietHours = QuietHours & {
  userId: string;
};

export type GlobalPolicyEffect = 'deny';

export type GlobalPolicy = {
  id: string;
  notificationType: NotificationType | null;
  channel: Channel | null;
  region: Region | null;
  effect: GlobalPolicyEffect;
  active: boolean;
  reason: DecisionReason;
  description?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
};

export type UpdatePreferenceItem = PreferenceKey & {
  enabled: boolean;
};

export type UpdatePreferencesCommand = {
  preferences?: UpdatePreferenceItem[];
  quietHours?: QuietHours;
};

export type PreferencesResponse = {
  userId: string;
  preferences: PreferenceView[];
  quietHours: QuietHours | null;
};

export type EvaluationRequest = PreferenceKey & {
  userId: string;
  region: Region;
  datetime: string;
};

export type EvaluationResult = {
  decision: Decision;
  reason: DecisionReason;
  details?: string;
};

export function isChannel(value: unknown): value is Channel {
  return typeof value === 'string' && channels.includes(value as Channel);
}

export function isNotificationType(value: unknown): value is NotificationType {
  return typeof value === 'string' && notificationTypes.includes(value as NotificationType);
}

export function isTransactionalNotification(notificationType: NotificationType): boolean {
  return notificationType.startsWith('transactional_');
}

export function isQuietHourSensitive(notificationType: NotificationType): boolean {
  return !isTransactionalNotification(notificationType);
}

export function preferenceKeyOf(key: PreferenceKey): string {
  return `${key.notificationType}:${key.channel}`;
}
