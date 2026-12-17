import { z } from 'zod';

const DEV_JWT_SECRET = 'dev-only-access-token-secret-change-me-in-production';

const flag = (fallback: boolean) =>
  z
    .enum(['true', 'false'])
    .default(fallback ? 'true' : 'false')
    .transform((value) => value === 'true');

const optionalString = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.string().optional(),
);

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    /** Comma-separated list of browser origins allowed by CORS and Socket.io. */
    WEB_ORIGIN: z
      .string()
      .default('http://localhost:3000')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      ),
    TRUST_PROXY: flag(false),

    DATABASE_URL: optionalString,
    PGLITE_DATA_DIR: z.string().default('./.pglite-data'),
    AUTO_SEED: flag(true),

    JWT_ACCESS_SECRET: z.string().min(32).default(DEV_JWT_SECRET),
    JWT_ACCESS_TTL_SECONDS: z.coerce
      .number()
      .int()
      .positive()
      .default(15 * 60),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
    /** A rotated token replayed within this window is a race between tabs, not theft. */
    REFRESH_REUSE_GRACE_SECONDS: z.coerce.number().int().min(0).max(60).default(10),
    COOKIE_SECURE: flag(false),
    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),

    AI_SEARCH_ENABLED: flag(true),
    AI_SEARCH_MODEL: z.string().default('claude-opus-5-5'),
    AI_SEARCH_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),

    UPLOADS_DIR: z.string().default('./uploads'),
    SWAGGER_ENABLED: flag(true),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.JWT_ACCESS_SECRET === DEV_JWT_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_ACCESS_SECRET'],
        message: 'Set a real JWT_ACCESS_SECRET in production',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export const validateEnv = (raw: Record<string, unknown>): Env => {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
};
