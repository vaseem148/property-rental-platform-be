import type { NestExpressApplication } from '@nestjs/platform-express';
import { createTestApp, http } from './utils/test-app';

interface Card {
  id: string;
  area: string;
  bedrooms: number;
  annualRent: number;
  furnished: boolean;
  metroDistanceM: number | null;
}

describe('Listings search (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(() => app.close());

  it('paginates active listings only', async () => {
    const res = await http(app).get('/api/listings').query({ pageSize: 5 }).expect(200);
    // 40 seeded listings: 3 drafts and 2 rented are hidden from the public search.
    expect(res.body).toMatchObject({ total: 35, page: 1, pageSize: 5, totalPages: 7 });
    expect(res.body.items).toHaveLength(5);
  });

  it('combines filters', async () => {
    const res = await http(app)
      .get('/api/listings')
      .query({
        area: 'dubai-marina',
        minBedrooms: 1,
        maxPrice: 200000,
        sort: 'price_asc',
        pageSize: 50,
      })
      .expect(200);
    const items = res.body.items as Card[];

    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(item.area).toBe('dubai-marina');
      expect(item.bedrooms).toBeGreaterThanOrEqual(1);
      expect(item.annualRent).toBeLessThanOrEqual(200000);
    }
    const rents = items.map((item) => item.annualRent);
    expect(rents).toEqual([...rents].sort((a, b) => a - b));
  });

  it('filters studios near a metro station', async () => {
    const res = await http(app)
      .get('/api/listings')
      .query({ bedrooms: 0, nearMetro: true, pageSize: 50 })
      .expect(200);
    for (const item of res.body.items as Card[]) {
      expect(item.bedrooms).toBe(0);
      expect(item.metroDistanceM).toBeLessThanOrEqual(800);
    }
  });

  it('rejects unknown filter values', async () => {
    const res = await http(app)
      .get('/api/listings')
      .query({ area: 'atlantis', sort: 'random' })
      .expect(400);
    expect(res.body.details).toHaveLength(2);
  });

  it('serves a listing detail with its agent and counts the view', async () => {
    const { body: page } = await http(app).get('/api/listings').query({ pageSize: 1 }).expect(200);
    const id = (page.items as Card[])[0].id;

    const first = await http(app).get(`/api/listings/${id}`).expect(200);
    expect(first.body).toMatchObject({
      id,
      agent: { name: expect.any(String) },
      images: expect.any(Array),
    });
    const second = await http(app).get(`/api/listings/${id}`).expect(200);
    expect(second.body.viewCount).toBe(first.body.viewCount + 1);

    await http(app).get(`/api/listings/${id}/similar`).expect(200);
  });

  it('returns 404 for an unknown listing and 400 for a malformed id', async () => {
    await http(app).get('/api/listings/00000000-0000-4000-8000-000000000000').expect(404);
    await http(app).get('/api/listings/not-a-uuid').expect(400);
  });

  it('answers AI search with the rules parser when Claude is not configured', async () => {
    const res = await http(app)
      .post('/api/search/ai')
      .send({ query: 'Furnished 1BR in Dubai Marina near metro under 120k' })
      .expect(200);

    expect(res.body).toMatchObject({
      source: 'rules',
      fallbackReason: 'disabled',
      filters: {
        area: 'dubai-marina',
        bedrooms: 1,
        furnished: true,
        nearMetro: true,
        maxPrice: 120000,
      },
    });
    for (const item of res.body.results.items as Card[]) {
      expect(item).toMatchObject({ area: 'dubai-marina', bedrooms: 1, furnished: true });
    }
  });

  it('understands Arabic queries', async () => {
    const res = await http(app)
      .post('/api/search/ai')
      .send({ query: 'شقة غرفتين في دبي مارينا' })
      .expect(200);
    expect(res.body.filters).toMatchObject({ area: 'dubai-marina', bedrooms: 2 });
  });

  it('validates the AI search query', async () => {
    await http(app).post('/api/search/ai').send({ query: '' }).expect(400);
  });

  it('reports health', async () => {
    const res = await http(app).get('/api/health').expect(200);
    expect(res.body).toMatchObject({
      status: 'ok',
      database: 'pglite',
      aiSearch: { enabled: false, circuitOpen: false },
    });
  });
});
