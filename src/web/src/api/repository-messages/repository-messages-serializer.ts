import type { SeenMessages } from '@typings/repository-messages';

const serializeSeenToApi = (seen: SeenMessages): { seen: SeenMessages } => ({ seen });

export default serializeSeenToApi;
