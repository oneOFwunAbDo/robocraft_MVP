import { createApi } from '@friday/api-client';
import { API_URL, getToken } from './session';

export { ApiError, type PolicyRuleDto as PolicyRule } from '@friday/api-client';

export const api = createApi({ baseUrl: API_URL, getToken });
