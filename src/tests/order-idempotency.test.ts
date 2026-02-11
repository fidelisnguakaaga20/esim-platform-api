import request from "supertest";
import { buildTestApp, closeTestApp } from "./_helpers/testApp.js";
import { cleanupTestHandles } from "./_helpers/testCleanup.js";
import { env } from "../common/env.js";

describe("Orders: idempotency", () => {
  let app: any;

  beforeAll(async () => {
    app = await buildTestApp();
  });

  afterAll(async () => {
    await closeTestApp(app);
    await cleanupTestHandles();
  });

  it("POST /orders is idempotent for same (user_id, Idempotency-Key)", async () => {
    const adminEmail = `admin_${Date.now()}@test.com`;
    const adminPass = "Password123!";

    await request(app.server)
      .post("/auth/signup")
      .send({ email: adminEmail, password: adminPass, role: "ADMIN" })
      .expect(200);

    const adminLogin = await request(app.server)
      .post("/auth/login")
      .send({ email: adminEmail, password: adminPass })
      .expect(200);

    const adminToken = adminLogin.body.token;

    const plan = await request(app.server)
      .post("/plans")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Nigeria 1GB",
        country_or_region: "NG",
        data_amount_mb: 1024,
        validity_days: 7,
        price: 10,
        currency: "USD",
        provider_sku: "SKU-NG-1GB",
        is_active: true,
      })
      .expect(201);

    const userEmail = `user_${Date.now()}@test.com`;
    const userPass = "Password123!";

    await request(app.server).post("/auth/signup").send({ email: userEmail, password: userPass }).expect(200);

    const userLogin = await request(app.server)
      .post("/auth/login")
      .send({ email: userEmail, password: userPass })
      .expect(200);

    const userToken = userLogin.body.token;

    const idemKey = `idem-${Date.now()}`;

    const first = await request(app.server)
      .post("/orders")
      .set("Authorization", `Bearer ${userToken}`)
      .set("Idempotency-Key", idemKey)
      .send({ planId: plan.body.id })
      .expect(201);

    const second = await request(app.server)
      .post("/orders")
      .set("Authorization", `Bearer ${userToken}`)
      .set("Idempotency-Key", idemKey)
      .send({ planId: plan.body.id })
      .expect(200);

    expect(second.body.id).toBe(first.body.id);
    expect(second.body.idempotency_key).toBe(idemKey);
    expect(second.body.currency).toBe("USD");
  });
});
