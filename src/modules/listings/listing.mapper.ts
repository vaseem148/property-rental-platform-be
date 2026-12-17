import type { PropertyType, ListingStatus } from '../../common/constants/domain';
import { perChequeAmount } from '../../common/utils/rent';
import type { ListingRow, UserRow } from '../../database/schema';

export interface ListingCard {
  id: string;
  titleEn: string;
  titleAr: string;
  type: PropertyType;
  bedrooms: number;
  bathrooms: number;
  sizeSqft: number;
  annualRent: number;
  cheques: number;
  perCheque: number;
  furnished: boolean;
  petsAllowed: boolean;
  area: string;
  lat: number;
  lng: number;
  metroStation: string | null;
  metroDistanceM: number | null;
  images: string[];
  status: ListingStatus;
  viewCount: number;
  publishedAt: string | null;
}

export interface AgentSummary {
  id: string;
  name: string;
  agencyName: string | null;
  phone: string | null;
  email: string;
  avatarUrl: string | null;
  languages: string[];
}

export interface ListingDetail extends ListingCard {
  descriptionEn: string;
  descriptionAr: string;
  amenities: string[];
  agent: AgentSummary;
  isFavourite: boolean;
  submittedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export const toListingCard = (row: ListingRow): ListingCard => ({
  id: row.id,
  titleEn: row.titleEn,
  titleAr: row.titleAr,
  type: row.type,
  bedrooms: row.bedrooms,
  bathrooms: row.bathrooms,
  sizeSqft: row.sizeSqft,
  annualRent: row.annualRent,
  cheques: row.cheques,
  perCheque: perChequeAmount(row.annualRent, row.cheques),
  furnished: row.furnished,
  petsAllowed: row.petsAllowed,
  area: row.area,
  lat: row.lat,
  lng: row.lng,
  metroStation: row.metroStation,
  metroDistanceM: row.metroDistanceM,
  images: row.images,
  status: row.status,
  viewCount: row.viewCount,
  publishedAt: row.publishedAt?.toISOString() ?? null,
});

export const toAgentSummary = (user: UserRow): AgentSummary => ({
  id: user.id,
  name: user.name,
  agencyName: user.agencyName,
  phone: user.phone,
  email: user.email,
  avatarUrl: user.avatarUrl,
  languages: user.languages,
});

export const toListingDetail = (
  row: ListingRow,
  agent: UserRow,
  isFavourite: boolean,
): ListingDetail => ({
  ...toListingCard(row),
  descriptionEn: row.descriptionEn,
  descriptionAr: row.descriptionAr,
  amenities: row.amenities,
  agent: toAgentSummary(agent),
  isFavourite,
  submittedAt: row.submittedAt?.toISOString() ?? null,
  reviewNote: row.reviewNote,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});
