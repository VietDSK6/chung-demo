import { handleApi } from '../lib/api.mjs';
export default { fetch: (request) => handleApi('version', request) };
