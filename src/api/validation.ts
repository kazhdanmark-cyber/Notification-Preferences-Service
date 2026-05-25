import { DomainError, assertNonEmptyString } from '../domain/errors';
import type { EvaluationRequest, QuietHours, UpdatePreferenceItem, UpdatePreferencesCommand } from '../domain/types';
import { isChannel, isNotificationType } from '../domain/types';

type JsonRecord = Record<string, unknown>;

export function parseUpdatePreferencesBody(body: unknown): UpdatePreferencesCommand {
  const record = asRecord(body, 'body');
  const command: UpdatePreferencesCommand = {};

  if (Array.isArray(record.preferences)) {
    command.preferences = record.preferences.map((item, index) => parsePreferenceItem(item, `preferences[${index}]`));
  } else if (
    record.notificationType !== undefined ||
    record.channel !== undefined ||
    record.enabled !== undefined
  ) {
    command.preferences = [parsePreferenceItem(record, 'body')];
  } else if (record.preferences !== undefined) {
    throw new DomainError('invalid_preferences', 'preferences must be an array');
  }

  if (record.quietHours !== undefined) {
    command.quietHours = parseQuietHours(record.quietHours);
  }

  return command;
}

export function parseEvaluationBody(body: unknown): EvaluationRequest {
  const record = asRecord(body, 'body');
  assertNonEmptyString(record.userId, 'userId');
  assertNonEmptyString(record.region, 'region');
  assertNonEmptyString(record.datetime, 'datetime');

  const preference = parsePreferenceItem({ ...record, enabled: true }, 'body');

  return {
    userId: record.userId,
    notificationType: preference.notificationType,
    channel: preference.channel,
    region: record.region,
    datetime: record.datetime
  };
}

function parsePreferenceItem(value: unknown, field: string): UpdatePreferenceItem {
  const record = asRecord(value, field);

  if (!isNotificationType(record.notificationType)) {
    throw new DomainError('invalid_notification_type', `${field}.notificationType is not supported`);
  }

  if (!isChannel(record.channel)) {
    throw new DomainError('invalid_channel', `${field}.channel is not supported`);
  }

  if (typeof record.enabled !== 'boolean') {
    throw new DomainError('invalid_enabled', `${field}.enabled must be a boolean`);
  }

  return {
    notificationType: record.notificationType,
    channel: record.channel,
    enabled: record.enabled
  };
}

function parseQuietHours(value: unknown): QuietHours {
  const record = asRecord(value, 'quietHours');

  if (typeof record.enabled !== 'boolean') {
    throw new DomainError('invalid_quiet_hours', 'quietHours.enabled must be a boolean');
  }

  assertNonEmptyString(record.start, 'quietHours.start');
  assertNonEmptyString(record.end, 'quietHours.end');
  assertNonEmptyString(record.timezone, 'quietHours.timezone');

  return {
    enabled: record.enabled,
    start: record.start,
    end: record.end,
    timezone: record.timezone
  };
}

function asRecord(value: unknown, field: string): JsonRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new DomainError('invalid_request', `${field} must be an object`);
  }

  return value as JsonRecord;
}
