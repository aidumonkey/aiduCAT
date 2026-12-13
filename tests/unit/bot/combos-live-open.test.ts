import { afterEach, describe, expect, it, vi } from 'vitest';

// 12-13 (Wei): a combo added in 10router did not show on /model for up to
// five minutes. Opening the card now pulls /api/combos live, with a short cap.

vi.mock('../../../src/core/logger', () => ({
  log: { warn: vi.fn(), info: vi.fn(), debug: vi.fn(), error: vi.fn(), fail: vi.fn() },
}));

const TR = { baseUrl: 'https://router.example', token: 'tok-test' };
const body = (names: string[]) =>
  new Response(JSON.stringify({ combos: names.map((n, i) => ({ id: `id-${i}`, name: n, models: [] })) }), { status: 200 });

async function load() {
  vi.resetModules();
  return import('../../../src/bot/tenrouter');
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('/model open pulls combos live', () => {
  it('a fresh cache still picks up a combo added a moment ago', async () => {
    let names = ['GLM-5.3-Flash'];
    const fetchMock = vi.fn(async (u: string) => (String(u).endsWith('/api/combos') ? body(names) : new Response('{}', { status: 500 })));
    vi.stubGlobal('fetch', fetchMock);
    const { fetchCombos, cachedCombos } = await load();
    await fetchCombos(TR); // warm
    names = ['GLM-5.3-Flash', 'Phanthy-Fast'];
    expect((await fetchCombos(TR)).combos.map((c) => c.name)).toEqual(['GLM-5.3-Flash']); // plain read: cache
    const cat = await fetchCombos(TR, { live: true });
    expect(cat.source).toBe('live');
    expect(cat.combos.map((c) => c.name)).toEqual(['GLM-5.3-Flash', 'Phanthy-Fast']);
    // the conversation path (pi models.json) sees it too
    expect(cachedCombos()?.map((c) => c.name)).toContain('Phanthy-Fast');
  });

  it('a slow gateway falls back to the cache after the cap and the pull still lands', async () => {
    let release!: () => void;
    let slow = false;
    const fetchMock = vi.fn(async (u: string) => {
      if (!String(u).endsWith('/api/combos')) return new Response('{}', { status: 500 });
      if (slow) await new Promise<void>((r) => (release = r));
      return body(slow ? ['A', 'B'] : ['A']);
    });
    vi.stubGlobal('fetch', fetchMock);
    const { fetchCombos, cachedCombos } = await load();
    await fetchCombos(TR);
    slow = true;
    const t0 = Date.now();
    const cat = await fetchCombos(TR, { live: true });
    expect(Date.now() - t0).toBeLessThan(3_000);
    expect(cat.source).toBe('cached');
    expect(cat.combos.map((c) => c.name)).toEqual(['A']);
    release();
    await new Promise((r) => setTimeout(r, 20));
    expect(cachedCombos()?.map((c) => c.name)).toEqual(['A', 'B']);
  });

  it('does not hit /v1/models on every open', async () => {
    process.env.AIDU_10ROUTER_API_KEY = 'k';
    const fetchMock = vi.fn(async (u: string) =>
      String(u).endsWith('/api/combos') ? body(['A']) : new Response(JSON.stringify({ data: [{ id: 'A', context_length: 100 }] }), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { fetchCombos } = await load();
    await fetchCombos(TR);
    await new Promise((r) => setTimeout(r, 10));
    for (let i = 0; i < 4; i++) await fetchCombos(TR, { live: true });
    await new Promise((r) => setTimeout(r, 10));
    const models = fetchMock.mock.calls.filter(([u]) => String(u).endsWith('/v1/models'));
    expect(models).toHaveLength(1);
    delete process.env.AIDU_10ROUTER_API_KEY;
  });
});
