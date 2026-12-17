import { AREAS } from '../../common/constants/areas';
import type { PropertyType, SortOption } from '../../common/constants/domain';
import type { ListingFilters } from '../../common/types/listing-filters';

/**
 * Deterministic keyword/regex parser. It is the fallback whenever the AI parser is
 * unavailable, so it has to cope with the common phrasings on its own:
 * "2BHK near metro in Marina under 80k, furnished", "studio jvc below 50,000",
 * "شقة غرفتين في دبي مارينا".
 */
export function parseWithRules(query: string): ListingFilters {
  const text = normalise(query);
  const filters: ListingFilters = {};

  const area = matchArea(text);
  if (area) filters.area = area;

  const type = matchType(text);
  if (type) filters.type = type;

  Object.assign(filters, matchBedrooms(text));
  Object.assign(filters, matchPrice(text));

  const furnished = matchFurnished(text);
  if (furnished !== undefined) filters.furnished = furnished;

  if (/\b(pets?|dogs?|cats?|pet[- ]friendly)\b|حيوان|حيوانات|اليفه/.test(text))
    filters.petsAllowed = true;
  if (/\b(metro|subway|tube|station)\b|مترو|محطه/.test(text)) filters.nearMetro = true;

  const sort = matchSort(text);
  if (sort) filters.sort = sort;

  return filters;
}

/** Lower-cases, folds Arabic letter variants and digits, and strips punctuation noise. */
export function normalise(input: string): string {
  return input
    .toLowerCase()
    .replace(/[ً-ْـ]/g, '') // Arabic diacritics and tatweel
    .replace(/[إأآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[،,](?=\d{3})/g, '') // thousands separators: 100,000 -> 100000
    .replace(/[،,;!?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const AREA_ALIASES = AREAS.flatMap((area) =>
  area.aliases.map((alias) => ({ slug: area.slug, alias: normalise(alias) })),
).sort((a, b) => b.alias.length - a.alias.length); // longest first: "dubai marina" before "marina"

function matchArea(text: string): ListingFilters['area'] {
  for (const { slug, alias } of AREA_ALIASES) {
    const isLatin = /^[a-z0-9 ]+$/.test(alias);
    const pattern = isLatin ? new RegExp(`\\b${escape(alias)}\\b`) : new RegExp(escape(alias));
    if (pattern.test(text)) return slug;
  }
  return undefined;
}

const TYPE_PATTERNS: [PropertyType, RegExp][] = [
  ['penthouse', /\bpent ?house\b|بنتهاوس|بنت هاوس/],
  ['townhouse', /\btown ?houses?\b|تاون ?هاوس/],
  ['villa', /\bvillas?\b|فيلا|فلل|فله/],
  ['apartment', /\b(apartments?|flats?|apt)\b|شقه|شقق/],
];

function matchType(text: string): PropertyType | undefined {
  return TYPE_PATTERNS.find(([, pattern]) => pattern.test(text))?.[0];
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
};

function matchBedrooms(text: string): Pick<ListingFilters, 'bedrooms' | 'minBedrooms'> {
  if (/\bstudios?\b|استوديو|ستوديو/.test(text)) return { bedrooms: 0 };

  const plus = /(\d+)\s*\+\s*(?:bhk|br|b\/r|beds?|bedrooms?|bdr?)\b/.exec(text);
  if (plus?.[1]) return { minBedrooms: Number(plus[1]) };

  const digits = /(\d+)\s*-?\s*(?:bhk|br|b\/r|beds?|bedrooms?|bdr?|bed ?room)\b/.exec(text);
  if (digits?.[1]) return { bedrooms: Number(digits[1]) };

  const words = /\b(one|two|three|four|five|six)[ -](?:bhk|br|beds?|bedrooms?)\b/.exec(text);
  if (words?.[1]) return { bedrooms: NUMBER_WORDS[words[1]] };

  // Arabic: "غرفه" (1), "غرفتين/غرفتان" (2), "3 غرف" / "ثلاث غرف"
  if (/غرفتين|غرفتان/.test(text)) return { bedrooms: 2 };
  const arabicCount = /(\d+|ثلاث|اربع|خمس)\s*غرف/.exec(text);
  if (arabicCount?.[1]) {
    const words: Record<string, number> = { ثلاث: 3, اربع: 4, خمس: 5 };
    return { bedrooms: words[arabicCount[1]] ?? Number(arabicCount[1]) };
  }
  if (/غرفه (?:نوم )?واحده|غرفه نوم/.test(text)) return { bedrooms: 1 };

  return {};
}

const MAX_WORDS = String.raw`under|below|less than|max(?:imum)?|up to|upto|within|budget(?: of)?|cheaper than|<`;
const MIN_WORDS = String.raw`over|above|more than|min(?:imum)?|from|at least|starting|>`;
const AMOUNT = String.raw`(?:aed|dhs?|dirhams?)?\s*(\d+(?:\.\d+)?)\s*(k|m|thousand|million|الف|ألف)?`;

function matchPrice(input: string): Pick<ListingFilters, 'minPrice' | 'maxPrice'> {
  // Distances and durations ("within 500m of the metro", "5 min walk") are not prices.
  const text = input.replace(
    /\b\d+(?:\.\d+)?\s*(?:m|meters?|metres?|km|mins?|minutes?)\s+(?:walk|of|from|to|away)\b/g,
    ' ',
  );
  const monthly = /\b(per month|a month|monthly|\/month|pm)\b|شهري|بالشهر/.test(text);
  const toAnnual = (value: string, unit?: string) => {
    const amount = toAed(value, unit);
    return monthly ? amount * 12 : amount;
  };

  const between = new RegExp(String.raw`between\s+${AMOUNT}\s+(?:and|to|-)\s+${AMOUNT}`).exec(text);
  if (between?.[1] && between[3]) {
    // "between 60 and 80k": the unit on the upper bound applies to both.
    const unit = between[2] ?? between[4];
    return {
      minPrice: toAnnual(between[1], unit),
      maxPrice: toAnnual(between[3], between[4] ?? unit),
    };
  }

  const result: Pick<ListingFilters, 'minPrice' | 'maxPrice'> = {};
  const max = new RegExp(String.raw`(?:${MAX_WORDS})\s*${AMOUNT}`).exec(text);
  if (max?.[1]) result.maxPrice = toAnnual(max[1], max[2]);

  const min = new RegExp(String.raw`(?:${MIN_WORDS})\s*${AMOUNT}`).exec(text);
  if (min?.[1]) result.minPrice = toAnnual(min[1], min[2]);

  const arabicMax = /(?:اقل من|تحت|حتي|بحد اقصي|لا يزيد عن)\s*(\d+(?:\.\d+)?)\s*(الف|مليون)?/.exec(
    text,
  );
  if (arabicMax?.[1] && result.maxPrice === undefined) {
    result.maxPrice = toAnnual(arabicMax[1], arabicMax[2] === 'مليون' ? 'm' : arabicMax[2]);
  }

  // A bare "80k" with no qualifier reads as a budget ceiling.
  if (result.maxPrice === undefined && result.minPrice === undefined) {
    const bare = /\b(\d+(?:\.\d+)?)\s*(k|m)\b/.exec(text);
    if (bare?.[1]) result.maxPrice = toAnnual(bare[1], bare[2]);
  }
  return result;
}

/** "80k" -> 80000; "1.2m" -> 1200000; a bare "80" is read as thousands, since no Dubai rent is AED 80. */
function toAed(value: string, unit?: string): number {
  const amount = Number(value);
  if (unit === 'm' || unit === 'million') return Math.round(amount * 1_000_000);
  if (unit === 'k' || unit === 'thousand' || unit === 'الف' || unit === 'ألف')
    return Math.round(amount * 1000);
  return amount < 1000 ? Math.round(amount * 1000) : Math.round(amount);
}

function matchFurnished(text: string): boolean | undefined {
  if (/\bun-?furnished\b|\bnot furnished\b|غير مفروش/.test(text)) return false;
  if (/\bfurnished\b|مفروش/.test(text)) return true;
  return undefined;
}

function matchSort(text: string): SortOption | undefined {
  if (/\b(cheapest|lowest price|affordable|cheap)\b|ارخص|رخيص/.test(text)) return 'price_asc';
  if (/\b(luxury|most expensive|premium)\b|فاخر/.test(text)) return 'price_desc';
  if (/\b(biggest|largest|spacious)\b|اكبر|واسع/.test(text)) return 'size_desc';
  if (/\b(newest|latest|new)\b|احدث|جديد/.test(text)) return 'newest';
  return undefined;
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
