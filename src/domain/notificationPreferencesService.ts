import { DomainError, assertNonEmptyString } from './errors';
import type { PreferencesRepository } from './preferencesRepository';
import { assertValidQuietHours, isWithinQuietHours, parseDateTime } from './time';
import {
  EvaluationRequest,
  EvaluationResult,
  PreferenceView,
  PreferencesResponse,
  QuietHours,
  UpdatePreferenceItem,
  UpdatePreferencesCommand,
  isChannel,
  isNotificationType,
  isQuietHourSensitive,
  preferenceKeyOf
} from './types';

type Logger = {
  info: (payload: Record<string, unknown>, message?: string) => void;
};

const noopLogger: Logger = {
  info: () => undefined
};

export class NotificationPreferencesService {
  constructor(
    private readonly repository: PreferencesRepository,
    private readonly logger: Logger = noopLogger
  ) {}

  async getPreferences(userId: string): Promise<PreferencesResponse> {
    assertNonEmptyString(userId, 'userId');

    const [defaults, userPreferences, quietHours] = await Promise.all([
      this.repository.listDefaultPreferences(),
      this.repository.listUserPreferences(userId),
      this.repository.getQuietHours(userId)
    ]);

    const preferences = new Map<string, PreferenceView>();

    for (const preference of defaults) {
      preferences.set(preferenceKeyOf(preference), {
        notificationType: preference.notificationType,
        channel: preference.channel,
        enabled: preference.enabled,
        source: 'default'
      });
    }

    for (const preference of userPreferences) {
      preferences.set(preferenceKeyOf(preference), {
        notificationType: preference.notificationType,
        channel: preference.channel,
        enabled: preference.enabled,
        source: 'user'
      });
    }

    return {
      userId,
      preferences: [...preferences.values()].sort(sortPreferenceViews),
      quietHours: quietHours ? toQuietHours(quietHours) : null
    };
  }

  async updatePreferences(userId: string, command: UpdatePreferencesCommand): Promise<PreferencesResponse> {
    assertNonEmptyString(userId, 'userId');

    for (const preference of command.preferences ?? []) {
      this.assertValidPreferenceItem(preference);
      await this.repository.setUserPreference(userId, preference);
      this.logger.info(
        {
          event: 'notification_preferences.preference_updated',
          userId,
          notificationType: preference.notificationType,
          channel: preference.channel,
          enabled: preference.enabled
        },
        'notification preference updated'
      );
    }

    if (command.quietHours) {
      assertValidQuietHours(command.quietHours);
      await this.repository.setQuietHours(userId, command.quietHours);
      this.logger.info(
        {
          event: 'notification_preferences.quiet_hours_updated',
          userId,
          enabled: command.quietHours.enabled,
          start: command.quietHours.start,
          end: command.quietHours.end,
          timezone: command.quietHours.timezone
        },
        'quiet hours updated'
      );
    }

    return this.getPreferences(userId);
  }

  async evaluate(request: EvaluationRequest): Promise<EvaluationResult> {
    this.assertValidEvaluationRequest(request);

    const policy = await this.repository.findMatchingGlobalPolicy(request);
    if (policy) {
      return this.logAndReturnDecision(request, {
        decision: 'deny',
        reason: 'blocked_by_global_policy',
        details: policy.description ?? `policy '${policy.id}' denied this notification`
      });
    }

    const [quietHours, preferences] = await Promise.all([
      this.repository.getQuietHours(request.userId),
      this.getPreferences(request.userId)
    ]);

    const date = parseDateTime(request.datetime);
    if (
      quietHours &&
      isQuietHourSensitive(request.notificationType) &&
      isWithinQuietHours(date, quietHours)
    ) {
      return this.logAndReturnDecision(request, {
        decision: 'deny',
        reason: 'blocked_by_quiet_hours'
      });
    }

    const preference = preferences.preferences.find(
      (item) => item.notificationType === request.notificationType && item.channel === request.channel
    );

    if (!preference) {
      return this.logAndReturnDecision(request, {
        decision: 'deny',
        reason: 'no_preference_configured'
      });
    }

    if (!preference.enabled) {
      return this.logAndReturnDecision(request, {
        decision: 'deny',
        reason: preference.source === 'user' ? 'disabled_by_user' : 'disabled_by_default'
      });
    }

    return this.logAndReturnDecision(request, {
      decision: 'allow',
      reason: 'allowed'
    });
  }

  private assertValidPreferenceItem(preference: UpdatePreferenceItem): void {
    if (!isNotificationType(preference.notificationType)) {
      throw new DomainError('invalid_notification_type', 'notificationType is not supported');
    }

    if (!isChannel(preference.channel)) {
      throw new DomainError('invalid_channel', 'channel is not supported');
    }

    if (typeof preference.enabled !== 'boolean') {
      throw new DomainError('invalid_enabled', 'enabled must be a boolean');
    }
  }

  private assertValidEvaluationRequest(request: EvaluationRequest): void {
    assertNonEmptyString(request.userId, 'userId');
    assertNonEmptyString(request.region, 'region');
    assertNonEmptyString(request.datetime, 'datetime');
    this.assertValidPreferenceItem({
      notificationType: request.notificationType,
      channel: request.channel,
      enabled: true
    });
    parseDateTime(request.datetime);
  }

  private logAndReturnDecision(request: EvaluationRequest, result: EvaluationResult): EvaluationResult {
    this.logger.info(
      {
        event: 'notification_preferences.evaluated',
        userId: request.userId,
        notificationType: request.notificationType,
        channel: request.channel,
        region: request.region,
        datetime: request.datetime,
        decision: result.decision,
        reason: result.reason
      },
      'notification preference evaluated'
    );

    return result;
  }
}

function toQuietHours(quietHours: QuietHours): QuietHours {
  return {
    enabled: quietHours.enabled,
    start: quietHours.start,
    end: quietHours.end,
    timezone: quietHours.timezone
  };
}

function sortPreferenceViews(left: PreferenceView, right: PreferenceView): number {
  return `${left.notificationType}:${left.channel}`.localeCompare(`${right.notificationType}:${right.channel}`);
}
