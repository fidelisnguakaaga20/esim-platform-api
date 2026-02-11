import {
  pgTable,
  uuid,
  varchar,
  text,
  integer,
  boolean,
  timestamp,
  pgEnum,
  unique,
} from "drizzle-orm/pg-core";

/* =======================
   ENUMS
======================= */

export const userRoleEnum = pgEnum("user_role", ["CUSTOMER", "ADMIN"]);

// ///// FIX: Separate order lifecycle from eSIM lifecycle properly
export const orderStatusEnum = pgEnum("order_status", [
  "CREATED",
  "PAID",
  "PROVISIONING",
  "PROVISIONED", // ///// added
  "FAILED",
]);

export const esimStateEnum = pgEnum("esim_state", [
  "ISSUED",
  "INSTALLED",
  "ACTIVE",
  "SUSPENDED",
  "TERMINATED",
]);

/* =======================
   USERS
======================= */

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  password_hash: text("password_hash").notNull(),
  role: userRoleEnum("role").notNull().default("CUSTOMER"),
  created_at: timestamp("created_at").defaultNow().notNull(),
  updated_at: timestamp("updated_at").defaultNow().notNull(),
});

/* =======================
   PLANS
======================= */

export const plans = pgTable("plans", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  country_or_region: varchar("country_or_region", { length: 100 }).notNull(),
  data_amount_mb: integer("data_amount_mb").notNull(),
  validity_days: integer("validity_days").notNull(),
  price: integer("price").notNull(),
  currency: varchar("currency", { length: 10 }).notNull(),
  provider_sku: varchar("provider_sku", { length: 100 }).notNull(),
  is_active: boolean("is_active").default(true).notNull(),
});

/* =======================
   ORDERS
======================= */

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    user_id: uuid("user_id")
      .references(() => users.id)
      .notNull(),
    plan_id: uuid("plan_id")
      .references(() => plans.id)
      .notNull(),

    status: orderStatusEnum("status").notNull().default("CREATED"),

    amount: integer("amount").notNull(),
    currency: varchar("currency", { length: 10 }).notNull(),

    idempotency_key: varchar("idempotency_key", { length: 255 }).notNull(),

    created_at: timestamp("created_at").defaultNow().notNull(),
    updated_at: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => ({
    userIdempotencyUnique: unique("orders_user_id_idempotency_key_unique").on(
      t.user_id,
      t.idempotency_key
    ),
  })
);

/* =======================
   ESIMS
======================= */

export const esims = pgTable(
  "esims",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    order_id: uuid("order_id")
      .references(() => orders.id)
      .notNull(),

    activation_code: text("activation_code").notNull(),

    state: esimStateEnum("state").notNull().default("ISSUED"),

    created_at: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => ({
    orderUnique: unique("esims_order_id_unique").on(t.order_id),
  })
);
