const origin = 'https://ocube31.github.io';
const headers = {
  'Access-Control-Allow-Origin': origin,
  'Cache-Control': 'no-store'
};

export default {
  async fetch(request, env) {
    if (request.method !== 'POST' || request.headers.get('Origin') !== origin)
      return new Response(null, {status: 403});
    const token = await request.text();
    if (!/^[a-f0-9-]{36}$/.test(token))
      return new Response(null, {status: 400});
    return env.COUNTER.get(env.COUNTER.idFromName('home')).fetch(request.url, {
      method: 'POST', body: token
    });
  }
};

export class Counter {
  constructor(state) {
    this.storage = state.storage;
  }

  async fetch(request) {
    const token = await request.text();
    const result = await this.storage.transaction(async tx => {
      const date = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
      const counts = await tx.get('counts') || {total: 0};
      if (counts.date !== date) {
        counts.date = date;
        counts.today = 0;
      }
      const key = 'seen:' + date + ':' + token;
      if (!await tx.get(key)) {
        counts.today++;
        counts.total++;
        await tx.put(key, true);
        await tx.put('counts', counts);
      }
      return counts;
    });
    if (await this.storage.getAlarm() === null)
      await this.storage.setAlarm(Date.now() + 86400000);
    return Response.json(result, {headers});
  }

  async alarm() {
    const date = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    const old = await this.storage.list({prefix: 'seen:', end: 'seen:' + date, limit: 128});
    if (old.size) await this.storage.delete([...old.keys()]);
    await this.storage.setAlarm(Date.now() + (old.size === 128 ? 1000 : 86400000));
  }
}
