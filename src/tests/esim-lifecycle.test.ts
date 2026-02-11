import request from "supertest";
import { buildTestApp, closeTestApp } from "./_helpers/testApp.js";
import { cleanupTestHandles } from "./_helpers/testCleanup.js";
import { env } from "../common/env.js";

describe("eSIM lifecycle webhook", () => {
  let app: any;
  let orderId: string;

  beforeAll(async () => {
    app = await buildTestApp();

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

    await request(app.server)
      .post("/auth/signup")
      .send({ email: userEmail, password: userPass })
      .expect(200);

    const userLogin = await request(app.server)
      .post("/auth/login")
      .send({ email: userEmail, password: userPass })
      .expect(200);

    const userToken = userLogin.body.token;

    const order = await request(app.server)
      .post("/orders")
      .set("Authorization", `Bearer ${userToken}`)
      .set("Idempotency-Key", `idem-${Date.now()}`)
      .send({ planId: plan.body.id })
      .expect(201);

    const paid = await request(app.server)
      .post(`/orders/${order.body.id}/pay`)
      .set("Authorization", `Bearer ${userToken}`)
      .expect(200);

    orderId = paid.body.id;
  });

  afterAll(async () => {
    await closeTestApp(app);
    await cleanupTestHandles();
  });

  it("ISSUED → INSTALLED → ACTIVE succeeds and activation_code is redacted", async () => {
    const installed = await request(app.server)
      .post("/webhooks/esim-events")
      .set("X-Webhook-Secret", env.WEBHOOK_SECRET)
      .send({ orderId, event: "INSTALLED" })
      .expect(200);

    expect(installed.body.state).toBe("INSTALLED");
    expect(installed.body.activation_code).toBeUndefined();

    const active = await request(app.server)
      .post("/webhooks/esim-events")
      .set("X-Webhook-Secret", env.WEBHOOK_SECRET)
      .send({ orderId, event: "ACTIVE" })
      .expect(200);

    expect(active.body.state).toBe("ACTIVE");
    expect(active.body.activation_code).toBeUndefined();
  });

  it("rejects invalid transition", async () => {
    await request(app.server)
      .post("/webhooks/esim-events")
      .set("X-Webhook-Secret", env.WEBHOOK_SECRET)
      .send({ orderId, event: "ISSUED" }) // invalid
      .expect(409);
  });

  it("rejects invalid webhook secret", async () => {
    await request(app.server)
      .post("/webhooks/esim-events")
      .set("X-Webhook-Secret", "wrong-secret")
      .send({ orderId, event: "INSTALLED" })
      .expect(401);
  });
});
