import type { Place, SettingsChange } from '@typings/app';
import { placeSchema, settingsChangeSchema } from './app-schema';

export const serializeSettingsToApi = (change: SettingsChange): SettingsChange => (
  settingsChangeSchema.parse(change)
);

export const serializePathToApi = (path: string): { path: string } => ({ path });

export const serializePlaceToApi = (place: Place): Place => placeSchema.parse(place);
