import { Transform } from 'class-transformer';

/** Query strings arrive as "true"/"false"; anything else is left for @IsBoolean to reject. */
export const BooleanQuery = () =>
  Transform(({ value }: { value: unknown }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value;
  });
