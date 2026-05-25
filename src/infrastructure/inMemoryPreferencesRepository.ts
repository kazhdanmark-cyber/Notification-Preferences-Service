import type { PreferencesRepository } from '../domain/preferencesRepository';
import {
  DefaultPreference,
  EvaluationRequest,
  GlobalPolicy,
  QuietHours,
  UpdatePreferenceItem,
  UserPreference,
  UserQuietHours,
  preferenceKeyOf
} from '../domain/types';

export class InMemoryPreferencesRepository implements PreferencesRepository {
  private readonly defaults = new Map<string, DefaultPreference>();
  private readonly userPreferences = new Map<string, UserPreference>();
  private readonly quietHours = new Map<string, UserQuietHours>();
  private readonly globalPolicies: GlobalPolicy[];

  constructor(options: { defaults: DefaultPreference[]; globalPolicies?: GlobalPolicy[] }) {
    for (const preference of options.defaults) {
      this.defaults.set(preferenceKeyOf(preference), { ...preference });
    }

    this.globalPolicies = [...(options.globalPolicies ?? [])];
  }

  async listDefaultPreferences(): Promise<DefaultPreference[]> {
    return [...this.defaults.values()].map((preference) => ({ ...preference }));
  }

  async listUserPreferences(userId: string): Promise<UserPreference[]> {
    return [...this.userPreferences.values()]
      .filter((preference) => preference.userId === userId)
      .map((preference) => ({ ...preference }));
  }

  async setUserPreference(userId: string, preference: UpdatePreferenceItem): Promise<UserPreference> {
    const key = this.userPreferenceKey(userId, preference);
    const current = this.userPreferences.get(key);

    if (current && current.enabled === preference.enabled) {
      return { ...current };
    }

    const next: UserPreference = {
      userId,
      notificationType: preference.notificationType,
      channel: preference.channel,
      enabled: preference.enabled,
      updatedAt: new Date()
    };
    this.userPreferences.set(key, next);
    return { ...next };
  }

  async getQuietHours(userId: string): Promise<UserQuietHours | null> {
    const quietHours = this.quietHours.get(userId);
    return quietHours ? { ...quietHours } : null;
  }

  async setQuietHours(userId: string, quietHours: QuietHours): Promise<UserQuietHours> {
    const current = this.quietHours.get(userId);

    if (
      current &&
      current.enabled === quietHours.enabled &&
      current.start === quietHours.start &&
      current.end === quietHours.end &&
      current.timezone === quietHours.timezone
    ) {
      return { ...current };
    }

    const next: UserQuietHours = {
      userId,
      enabled: quietHours.enabled,
      start: quietHours.start,
      end: quietHours.end,
      timezone: quietHours.timezone,
      updatedAt: new Date()
    };
    this.quietHours.set(userId, next);
    return { ...next };
  }

  async findMatchingGlobalPolicy(request: EvaluationRequest): Promise<GlobalPolicy | null> {
    return (
      this.globalPolicies
        .filter((policy) => policy.active && policy.effect === 'deny')
        .filter((policy) => matches(policy.notificationType, request.notificationType))
        .filter((policy) => matches(policy.channel, request.channel))
        .filter((policy) => matchesRegion(policy.region, request.region))
        .sort((left, right) => specificity(right) - specificity(left))[0] ?? null
    );
  }

  private userPreferenceKey(userId: string, preference: UpdatePreferenceItem): string {
    return `${userId}:${preferenceKeyOf(preference)}`;
  }
}

function matches<T>(policyValue: T | null, requestValue: T): boolean {
  return policyValue === null || policyValue === requestValue;
}

function matchesRegion(policyRegion: string | null, requestRegion: string): boolean {
  return policyRegion === null || policyRegion === '*' || policyRegion === 'GLOBAL' || policyRegion === requestRegion;
}

function specificity(policy: GlobalPolicy): number {
  return [policy.notificationType, policy.channel, policy.region].filter(Boolean).length;
}
