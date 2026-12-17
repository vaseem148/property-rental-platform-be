export const ROLES = ['tenant', 'agent', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const PROPERTY_TYPES = ['apartment', 'villa', 'townhouse', 'studio', 'penthouse'] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];

export const LISTING_STATUSES = ['draft', 'active', 'rented'] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

export const VIEWING_STATUSES = [
  'requested',
  'approved',
  'declined',
  'reschedule_proposed',
  'cancelled',
] as const;
export type ViewingStatus = (typeof VIEWING_STATUSES)[number];

/** Dubai landlords typically accept the annual rent in 1, 2, 4, 6 or 12 post-dated cheques. */
export const CHEQUE_OPTIONS = [1, 2, 4, 6, 12] as const;
export type ChequeOption = (typeof CHEQUE_OPTIONS)[number];

export const SORT_OPTIONS = ['newest', 'price_asc', 'price_desc', 'size_desc', 'popular'] as const;
export type SortOption = (typeof SORT_OPTIONS)[number];

/** "Near metro" means a walk of 800 m or less (roughly 10 minutes in Dubai heat). */
export const NEAR_METRO_MAX_METRES = 800;

export const AMENITIES = [
  'pool',
  'private_pool',
  'gym',
  'balcony',
  'sea_view',
  'beach_access',
  'covered_parking',
  'concierge',
  'security',
  'maids_room',
  'study',
  'private_garden',
  'kids_play_area',
  'bbq_area',
  'pets_park',
  'built_in_wardrobes',
  'central_ac',
] as const;
export type Amenity = (typeof AMENITIES)[number];
