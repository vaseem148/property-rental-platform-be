import { normalise, parseWithRules } from './rules-parser';

describe('parseWithRules', () => {
  it.each([
    [
      '2BHK near metro in Marina under 80k, furnished',
      { area: 'dubai-marina', bedrooms: 2, nearMetro: true, maxPrice: 80000, furnished: true },
    ],
    [
      'studio in JVC below 50,000',
      { area: 'jumeirah-village-circle', bedrooms: 0, maxPrice: 50000 },
    ],
    [
      '2 bed apartment downtown max 90k',
      { area: 'downtown-dubai', type: 'apartment', bedrooms: 2, maxPrice: 90000 },
    ],
    [
      '3+ bedroom villa in Arabian Ranches, pets ok',
      { area: 'arabian-ranches', type: 'villa', minBedrooms: 3, petsAllowed: true },
    ],
    [
      'townhouse dubai hills between 150 and 250k',
      { area: 'dubai-hills-estate', type: 'townhouse', minPrice: 150000, maxPrice: 250000 },
    ],
    [
      'unfurnished one bedroom in business bay',
      { area: 'business-bay', bedrooms: 1, furnished: false },
    ],
    [
      'penthouse on the palm over 1.2m',
      { area: 'palm-jumeirah', type: 'penthouse', minPrice: 1200000 },
    ],
    [
      'cheapest flat in JLT',
      { area: 'jumeirah-lakes-towers', type: 'apartment', sort: 'price_asc' },
    ],
    ['1br deira under 7k a month', { area: 'deira', bedrooms: 1, maxPrice: 84000 }],
    ['2br marina 150k', { area: 'dubai-marina', bedrooms: 2, maxPrice: 150000 }],
  ])('parses "%s"', (query, expected) => {
    expect(parseWithRules(query)).toEqual(expected);
  });

  it.each([
    ['شقة غرفتين في دبي مارينا', { area: 'dubai-marina', type: 'apartment', bedrooms: 2 }],
    [
      'فيلا في المرابع العربية تسمح بالحيوانات الأليفة',
      { area: 'arabian-ranches', type: 'villa', petsAllowed: true },
    ],
    [
      'استوديو مفروش قرب المترو في ديرة',
      { area: 'deira', bedrooms: 0, furnished: true, nearMetro: true },
    ],
    ['شقة ٣ غرف أقل من ١٥٠ ألف', { type: 'apartment', bedrooms: 3, maxPrice: 150000 }],
    [
      'شقة غير مفروشة في الخليج التجاري',
      { area: 'business-bay', type: 'apartment', furnished: false },
    ],
  ])('parses Arabic "%s"', (query, expected) => {
    expect(parseWithRules(query)).toEqual(expected);
  });

  it('does not read a walking distance as a price', () => {
    expect(parseWithRules('1 bed within 500m of the metro')).toEqual({
      bedrooms: 1,
      nearMetro: true,
    });
  });

  it('prefers the longest matching area alias', () => {
    expect(parseWithRules('jumeirah village circle 2br').area).toBe('jumeirah-village-circle');
    expect(parseWithRules('jumeirah lakes towers studio').area).toBe('jumeirah-lakes-towers');
  });

  it('returns no filters for text that is not a property search', () => {
    expect(parseWithRules('hello there')).toEqual({});
  });
});

describe('normalise', () => {
  it('folds Arabic letter variants, digits and thousands separators', () => {
    expect(normalise('أقل من ١٠٠,٠٠٠ درهم')).toBe('اقل من 100000 درهم');
    expect(normalise('  Furnished,   2BR ')).toBe('furnished 2br');
  });
});
