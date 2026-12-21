export class SupabaseError extends Error {
  constructor(status, code) {
    super('Classroom database request failed.');
    this.status = status;
    this.code = code;
  }
}

export function classroomDatabase(env, fetchDatabase = fetch) {
  const url = new URL(env.SUPABASE_URL);
  const publishable = env.SUPABASE_ANON_KEY;
  const serverKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (url.protocol !== 'https:' || url.username || url.password || !publishable || !serverKey || publishable === serverKey) {
    throw Error('Classroom database is not configured.');
  }

  return async function database(path, {body, server = true, query, prefer} = {}) {
    const target = new URL('/rest/v1/' + path, url);
    target.search = new URLSearchParams(query);
    const key = server ? serverKey : publishable;
    const response = await fetchDatabase(target, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        apikey: key,
        ...(key.startsWith('eyJ') && {authorization: 'Bearer ' + key}),
        ...(body !== undefined && {'content-type': 'application/json'}),
        ...(prefer && {prefer}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(7000),
    });
    if (!response.ok) {
      const problem = await response.json().catch(() => ({}));
      throw new SupabaseError(response.status, problem.code);
    }
    return response.status === 204 ? null : response.json();
  };
}
