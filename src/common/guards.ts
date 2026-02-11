import { FastifyRequest, FastifyReply } from "fastify";

export async function authGuard(req: FastifyRequest, reply: FastifyReply) {
  try {
    await req.jwtVerify();
  } catch {
    return reply.code(401).send({ message: "Unauthorized" });
  }
}

export function requireRole(role: "ADMIN" | "CUSTOMER") {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const user = req.user as { role: string };
    if (!user || user.role !== role) {
      return reply.code(403).send({ message: "Forbidden" });
    }
  };
}
