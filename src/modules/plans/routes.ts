import { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "../../db/client.js";
import { plans } from "../../db/schema.js";
import { and, eq, ilike } from "drizzle-orm";
import { authGuard, requireRole } from "../../common/guards.js";

/* =====================
   SCHEMAS
===================== */

const createPlanSchema = z
  .object({
    name: z.string().min(1),
    country_or_region: z.string().min(1),
    data_amount_mb: z.number().int().positive(),
    validity_days: z.number().int().positive(),
    price: z.number().int().positive(),
    currency: z.string().min(1),
    provider_sku: z.string().min(1),
    is_active: z.boolean().optional(),
  })
  .strict();

const updatePlanSchema = createPlanSchema.partial().strict();

const listPlansQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(20),
    offset: z.coerce.number().int().min(0).default(0),

    country_or_region: z.string().min(1).optional(),
    q: z.string().min(1).optional(),

    // admin-only (public callers may pass but it will be ignored)
    include_inactive: z.coerce.boolean().optional(),
  })
  .strict();

/* =====================
   ROUTES
===================== */

export async function planRoutes(app: FastifyInstance) {
  /**
   * GET /plans (public)
   * - Always returns only active plans for non-admin callers
   */
  app.get("/plans", async (req, reply) => {
    const query = listPlansQuerySchema.parse(req.query);

    // NOTE: this route is public, so req.user will usually be undefined.
    // If you later add optional JWT parsing, this logic still works.
    const jwtUser = (req as any).user as { role?: string } | undefined;
    const isAdmin = jwtUser?.role === "ADMIN";

    const shouldIncludeInactive = isAdmin && query.include_inactive === true;

    const whereClauses = [
      shouldIncludeInactive ? undefined : eq(plans.is_active, true),
      query.country_or_region
        ? eq(plans.country_or_region, query.country_or_region)
        : undefined,
      query.q ? ilike(plans.name, `%${query.q}%`) : undefined,
    ].filter(Boolean) as any[];

    const where = whereClauses.length > 0 ? and(...whereClauses) : undefined;

    const items = await db
      .select()
      .from(plans)
      .where(where)
      .limit(query.limit)
      .offset(query.offset);

    return reply.send({
      items,
      meta: {
        limit: query.limit,
        offset: query.offset,
        returned: items.length,
      },
    });
  });

  /**
   * POST /plans (ADMIN)
   */
  app.post(
    "/plans",
    { preHandler: [authGuard, requireRole("ADMIN")] },
    async (req, reply) => {
      const body = createPlanSchema.parse(req.body);

      const [plan] = await db
        .insert(plans)
        .values({
          ...body,
          is_active: body.is_active ?? true,
        })
        .returning();

      return reply.code(201).send(plan);
    }
  );

  /**
   * PATCH /plans/:id (ADMIN)
   */
  app.patch(
    "/plans/:id",
    { preHandler: [authGuard, requireRole("ADMIN")] },
    async (req, reply) => {
      const params = z.object({ id: z.string().uuid() }).strict().parse(req.params);
      const body = updatePlanSchema.parse(req.body);

      const [updated] = await db
        .update(plans)
        .set(body)
        .where(eq(plans.id, params.id))
        .returning();

      if (!updated) {
        return reply.code(404).send({ message: "Plan not found" });
      }

      return reply.send(updated);
    }
  );
}
