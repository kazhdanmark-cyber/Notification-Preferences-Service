import type {
  DefaultPreference,
  EvaluationRequest,
  GlobalPolicy,
  QuietHours,
  UpdatePreferenceItem,
  UserPreference,
  UserQuietHours
} from './types';

export interface PreferencesRepository {
  listDefaultPreferences(): Promise<DefaultPreference[]>;
  listUserPreferences(userId: string): Promise<UserPreference[]>;
  setUserPreference(userId: string, preference: UpdatePreferenceItem): Promise<UserPreference>;
  getQuietHours(userId: string): Promise<UserQuietHours | null>;
  setQuietHours(userId: string, quietHours: QuietHours): Promise<UserQuietHours>;
  findMatchingGlobalPolicy(request: EvaluationRequest): Promise<GlobalPolicy | null>;
}
