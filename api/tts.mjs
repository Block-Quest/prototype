import {createTtsEndpoint} from '../backend/tts-endpoint.mjs';

const tts = createTtsEndpoint();
export default {fetch: request => tts(request, process.env)};
