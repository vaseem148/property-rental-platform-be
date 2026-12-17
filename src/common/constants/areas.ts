export const AREA_SLUGS = [
  'dubai-marina',
  'downtown-dubai',
  'jumeirah-village-circle',
  'business-bay',
  'jumeirah-lakes-towers',
  'palm-jumeirah',
  'deira',
  'al-barsha',
  'dubai-hills-estate',
  'arabian-ranches',
] as const;
export type AreaSlug = (typeof AREA_SLUGS)[number];

export interface Area {
  slug: AreaSlug;
  nameEn: string;
  nameAr: string;
  lat: number;
  lng: number;
  /** Lower-case English and Arabic phrases people use for the community. */
  aliases: readonly string[];
}

export const AREAS: readonly Area[] = [
  {
    slug: 'dubai-marina',
    nameEn: 'Dubai Marina',
    nameAr: 'دبي مارينا',
    lat: 25.0805,
    lng: 55.1403,
    aliases: ['dubai marina', 'marina', 'jbr', 'دبي مارينا', 'مارينا'],
  },
  {
    slug: 'downtown-dubai',
    nameEn: 'Downtown Dubai',
    nameAr: 'وسط مدينة دبي',
    lat: 25.1972,
    lng: 55.2744,
    aliases: [
      'downtown dubai',
      'downtown',
      'burj khalifa',
      'dubai mall',
      'داون تاون',
      'وسط مدينة دبي',
      'وسط المدينة',
    ],
  },
  {
    slug: 'jumeirah-village-circle',
    nameEn: 'Jumeirah Village Circle',
    nameAr: 'قرية جميرا الدائرية',
    lat: 25.0587,
    lng: 55.2066,
    aliases: [
      'jumeirah village circle',
      'jumeirah village',
      'jvc',
      'قرية جميرا الدائرية',
      'قرية جميرا',
    ],
  },
  {
    slug: 'business-bay',
    nameEn: 'Business Bay',
    nameAr: 'الخليج التجاري',
    lat: 25.185,
    lng: 55.265,
    aliases: ['business bay', 'الخليج التجاري', 'بزنس باي'],
  },
  {
    slug: 'jumeirah-lakes-towers',
    nameEn: 'Jumeirah Lakes Towers',
    nameAr: 'أبراج بحيرات جميرا',
    lat: 25.0693,
    lng: 55.1413,
    aliases: [
      'jumeirah lakes towers',
      'jumeirah lakes',
      'lakes towers',
      'jlt',
      'أبراج بحيرات جميرا',
      'بحيرات جميرا',
    ],
  },
  {
    slug: 'palm-jumeirah',
    nameEn: 'Palm Jumeirah',
    nameAr: 'نخلة جميرا',
    lat: 25.1124,
    lng: 55.139,
    aliases: ['palm jumeirah', 'the palm', 'palm', 'نخلة جميرا', 'النخلة'],
  },
  {
    slug: 'deira',
    nameEn: 'Deira',
    nameAr: 'ديرة',
    lat: 25.2711,
    lng: 55.3075,
    aliases: ['deira', 'ديرة'],
  },
  {
    slug: 'al-barsha',
    nameEn: 'Al Barsha',
    nameAr: 'البرشاء',
    lat: 25.1137,
    lng: 55.2004,
    aliases: ['al barsha', 'barsha', 'البرشاء', 'البرشا'],
  },
  {
    slug: 'dubai-hills-estate',
    nameEn: 'Dubai Hills Estate',
    nameAr: 'دبي هيلز استيت',
    lat: 25.1093,
    lng: 55.2397,
    aliases: ['dubai hills estate', 'dubai hills', 'دبي هيلز'],
  },
  {
    slug: 'arabian-ranches',
    nameEn: 'Arabian Ranches',
    nameAr: 'المرابع العربية',
    lat: 25.0558,
    lng: 55.269,
    aliases: ['arabian ranches', 'ranches', 'المرابع العربية', 'المرابع'],
  },
];

export const findArea = (slug: string): Area | undefined => AREAS.find((a) => a.slug === slug);
