/* The app on Cloudflare Workers. Cloudflare Pages uses functions/ directly and does not need this file. */
import { onRequest } from './functions/api/[[path]].js';

export default {
  fetch(request, env) {
    return new URL(request.url).pathname.startsWith('/api/') ? onRequest({ request, env }) : env.ASSETS.fetch(request);
  }
};
