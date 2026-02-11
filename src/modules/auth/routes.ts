import type { FastifyInstance } from "fastify";
import { z } from "zod";
import bcrypt from "bcrypt";
import { db } from "../../db/client.js";
import { users } from "../../db/schema.js";
import { eq } from "drizzle-orm";

// /// helper: detect pg unique violation (duplicate email)
function isUniqueViolation(err: unknown) {
  const e = err as any;
  // drizzle wraps pg error in `cause`
  const code = e?.cause?.code || e?.code;
  return code === "23505";
}

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  role: z.enum(["CUSTOMER", "ADMIN"]).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

export async function authRoutes(app: FastifyInstance) {
  app.post("/auth/signup", async (req, reply) => {
    const body = signupSchema.parse(req.body);

    const passwordHash = await bcrypt.hash(body.password, 12);
    const role = body.role ?? "CUSTOMER";

    try {
      const [created] = await db
        .insert(users)
        .values({
          email: body.email,
          password_hash: passwordHash,
          role,
        })
        .returning();

      const token = app.jwt.sign({
        sub: created.id,
        role: created.role,
      });

      return reply.send({ token });
    } catch (err) {
      // /// IMPORTANT: duplicate email must be 409 (not 500)
      if (isUniqueViolation(err)) {
        return reply.code(409).send({ message: "Email already exists" });
      }

      req.log.error({ err }, "Signup failed");
      return reply.code(500).send({ message: "Internal Server Error" });
    }
  });

  app.post("/auth/login", async (req, reply) => {
    const body = loginSchema.parse(req.body);

    const [user] = await db.select().from(users).where(eq(users.email, body.email));

    if (!user) {
      return reply.code(401).send({ message: "Invalid credentials" });
    }

    const ok = await bcrypt.compare(body.password, user.password_hash);
    if (!ok) {
      return reply.code(401).send({ message: "Invalid credentials" });
    }

    const token = app.jwt.sign({
      sub: user.id,
      role: user.role,
    });

    return reply.send({ token });
  });
}
