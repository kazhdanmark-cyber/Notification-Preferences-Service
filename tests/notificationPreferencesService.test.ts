import { beforeEach, describe, expect, it } from 'vitest';
import { NotificationPreferencesService } from '../src/domain/notificationPreferencesService';
import { InMemoryPreferencesRepository } from '../src/infrastructure/inMemoryPreferencesRepository';
import type { DefaultPreference, GlobalPolicy } from '../src/domain/types';

const defaultPreferences: DefaultPreference[] = [
  { notificationType: 'transactional_email', channel: 'email', enabled: true },
  { notificationType: 'marketing_email', channel: 'email', enabled: false },
  { notificationType: 'transactional_sms', channel: 'sms', enabled: true },
  { notificationType: 'marketing_sms', channel: 'sms', enabled: true },
  { notificationType: 'transactional_push', channel: 'push', enabled: true },
  { notificationType: 'marketing_push', channel: 'push', enabled: true },
  { notificationType: 'messenger_digest', channel: 'messenger', enabled: true }
];

const noopLogger = {
  info: () => undefined
};

describe('NotificationPreferencesService', () => {
  let repository: InMemoryPreferencesRepository;
  let service: NotificationPreferencesService;

  beforeEach(() => {
    repository = new InMemoryPreferencesRepository({ defaults: defaultPreferences });
    service = new NotificationPreferencesService(repository, noopLogger);
  });

  it('returns default preferences for a new user', async () => {
    const response = await service.getPreferences('user-1');

    expect(findPreference(response, 'transactional_email', 'email')).toMatchObject({
      enabled: true,
      source: 'default'
    });
    expect(findPreference(response, 'marketing_email', 'email')).toMatchObject({
      enabled: false,
      source: 'default'
    });
  });

  it('stores user preference overrides without changing unrelated defaults', async () => {
    const response = await service.updatePreferences('user-1', {
      preferences: [{ notificationType: 'marketing_email', channel: 'email', enabled: false }]
    });

    expect(findPreference(response, 'marketing_email', 'email')).toMatchObject({
      enabled: false,
      source: 'user'
    });
    expect(findPreference(response, 'transactional_email', 'email')).toMatchObject({
      enabled: true,
      source: 'default'
    });

    const marketingDecision = await service.evaluate({
      userId: 'user-1',
      notificationType: 'marketing_email',
      channel: 'email',
      region: 'US',
      datetime: '2026-05-21T12:00:00Z'
    });
    expect(marketingDecision).toMatchObject({ decision: 'deny', reason: 'disabled_by_user' });

    const transactionalDecision = await service.evaluate({
      userId: 'user-1',
      notificationType: 'transactional_email',
      channel: 'email',
      region: 'US',
      datetime: '2026-05-21T12:00:00Z'
    });
    expect(transactionalDecision).toMatchObject({ decision: 'allow', reason: 'allowed' });
  });

  it('blocks quiet-hour-sensitive notifications in the user timezone', async () => {
    await service.updatePreferences('user-1', {
      quietHours: {
        enabled: true,
        start: '22:00',
        end: '08:00',
        timezone: 'Asia/Yekaterinburg'
      }
    });

    const marketingPushDecision = await service.evaluate({
      userId: 'user-1',
      notificationType: 'marketing_push',
      channel: 'push',
      region: 'US',
      datetime: '2026-05-21T21:30:00Z'
    });
    expect(marketingPushDecision).toMatchObject({
      decision: 'deny',
      reason: 'blocked_by_quiet_hours'
    });

    const transactionalPushDecision = await service.evaluate({
      userId: 'user-1',
      notificationType: 'transactional_push',
      channel: 'push',
      region: 'US',
      datetime: '2026-05-21T21:30:00Z'
    });
    expect(transactionalPushDecision).toMatchObject({
      decision: 'allow',
      reason: 'allowed'
    });
  });

  it('applies global deny policies before user and default preferences', async () => {
    const policies: GlobalPolicy[] = [
      {
        id: 'deny-marketing-sms-eu',
        notificationType: 'marketing_sms',
        channel: 'sms',
        region: 'EU',
        effect: 'deny',
        active: true,
        reason: 'blocked_by_global_policy',
        description: 'Marketing SMS is disabled in EU.'
      }
    ];
    const repositoryWithPolicy = new InMemoryPreferencesRepository({
      defaults: defaultPreferences,
      globalPolicies: policies
    });
    const serviceWithPolicy = new NotificationPreferencesService(repositoryWithPolicy, noopLogger);

    const euDecision = await serviceWithPolicy.evaluate({
      userId: 'user-1',
      notificationType: 'marketing_sms',
      channel: 'sms',
      region: 'EU',
      datetime: '2026-05-21T12:00:00Z'
    });
    expect(euDecision).toMatchObject({ decision: 'deny', reason: 'blocked_by_global_policy' });

    const usDecision = await serviceWithPolicy.evaluate({
      userId: 'user-1',
      notificationType: 'marketing_sms',
      channel: 'sms',
      region: 'US',
      datetime: '2026-05-21T12:00:00Z'
    });
    expect(usDecision).toMatchObject({ decision: 'allow', reason: 'allowed' });
  });

  it('keeps repeated updates idempotent', async () => {
    await service.updatePreferences('user-1', {
      preferences: [{ notificationType: 'marketing_email', channel: 'email', enabled: false }]
    });
    const afterFirstUpdate = await service.getPreferences('user-1');

    await service.updatePreferences('user-1', {
      preferences: [{ notificationType: 'marketing_email', channel: 'email', enabled: false }]
    });
    const afterSecondUpdate = await service.getPreferences('user-1');

    expect(afterSecondUpdate).toEqual(afterFirstUpdate);
    expect(afterSecondUpdate.preferences.filter((item) => item.notificationType === 'marketing_email')).toHaveLength(1);
  });
});

function findPreference(
  response: Awaited<ReturnType<NotificationPreferencesService['getPreferences']>>,
  notificationType: string,
  channel: string
) {
  const preference = response.preferences.find(
    (item) => item.notificationType === notificationType && item.channel === channel
  );
  expect(preference).toBeDefined();
  return preference;
}
