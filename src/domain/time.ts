import { DomainError } from './errors';
import type { QuietHours } from './types';

const timePattern = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function assertValidTime(value: string, field: string): void {
  if (!timePattern.test(value)) {
    throw new DomainError('invalid_time', `${field} must be in HH:mm format`);
  }
}

export function assertValidTimezone(timezone: string): void {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date());
  } catch {
    throw new DomainError('invalid_timezone', `timezone '${timezone}' is not a valid IANA timezone`);
  }
}

export function assertValidQuietHours(quietHours: QuietHours): void {
  assertValidTime(quietHours.start, 'quietHours.start');
  assertValidTime(quietHours.end, 'quietHours.end');
  assertValidTimezone(quietHours.timezone);
}

export function parseDateTime(value: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new DomainError('invalid_datetime', 'datetime must be a valid ISO-8601 date-time');
  }

  return date;
}

export function parseTimeToMinutes(value: string): number {
  assertValidTime(value, 'time');
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

export function localMinutesInTimezone(date: Date, timezone: string): number {
  assertValidTimezone(timezone);
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  });
  const parts = formatter.formatToParts(date);
  const hour = Number(parts.find((part) => part.type === 'hour')?.value);
  const minute = Number(parts.find((part) => part.type === 'minute')?.value);

  if (Number.isNaN(hour) || Number.isNaN(minute)) {
    throw new DomainError('invalid_timezone', `could not resolve local time for '${timezone}'`);
  }

  return hour * 60 + minute;
}

export function isWithinQuietHours(date: Date, quietHours: QuietHours): boolean {
  if (!quietHours.enabled) {
    return false;
  }

  assertValidQuietHours(quietHours);

  const current = localMinutesInTimezone(date, quietHours.timezone);
  const start = parseTimeToMinutes(quietHours.start);
  const end = parseTimeToMinutes(quietHours.end);

  if (start === end) {
    return true;
  }

  if (start < end) {
    return current >= start && current < end;
  }

  return current >= start || current < end;
}
