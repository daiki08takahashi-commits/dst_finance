/* Runs on Cloudflare Pages. Passes every /api call on to the backend on Render,
   so that the browser sees one address and the login cookie stays safe.
   DST_API is set in the Cloudflare project, for example https://dst-finance.onrender.com */
export async function onRequest({ request, env }) {
  if (!env.DST_API) return Response.json({ error: 'none' }, { status: 404 });
  const { pathname, search } = new URL(request.url);
  const asleep = () => Response.json({ error: 'asleep' }, { status: 503 });
  try {
    const answer = await fetch(new Request(new URL(pathname + search, env.DST_API), request), { redirect: 'manual' });
    // a sleeping Render service answers with a web page of its own
    return (answer.headers.get('content-type') || '').startsWith('text/html') ? asleep() : answer;
  } catch {
    return asleep();
  }
}
