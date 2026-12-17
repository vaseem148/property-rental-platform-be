import { pgEnum } from 'drizzle-orm/pg-core';
import {
  LISTING_STATUSES,
  PROPERTY_TYPES,
  ROLES,
  VIEWING_STATUSES,
} from '../../common/constants/domain';

export const userRoleEnum = pgEnum('user_role', ROLES);
export const propertyTypeEnum = pgEnum('property_type', PROPERTY_TYPES);
export const listingStatusEnum = pgEnum('listing_status', LISTING_STATUSES);
export const viewingStatusEnum = pgEnum('viewing_status', VIEWING_STATUSES);
