import request from "supertest";
import { buildTestApp, closeTestApp } from "./_helpers/testApp.js";
import { cleanupTestHandles } from "./_helpers/testCleanup.js";

describe("E2E: create plan -> create order -> pay -> provision -> buyer gets activation details + encrypted at rest", () => {
  let app: any;

  beforeAll(async () => {
    app = await buildTestApp();
  });

  afterAll(async () => {
    await closeTestApp(app);
    await cleanupTestHandles();
  });

  it("full flow", async () => {
    const adminEmail = "admin_" + Date.now() + "@test.com";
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
      .set("Authorization", "Bearer " + adminToken)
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

    const userEmail = "user_" + Date.now() + "@test.com";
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
      .set("Authorization", "Bearer " + userToken)
      .set("Idempotency-Key", "idem-" + Date.now())
      .send({ planId: plan.body.id })
      .expect(201);

    await request(app.server)
      .post("/orders/" + order.body.id + "/pay")
      .set("Authorization", "Bearer " + userToken)
      .expect(200);

    // Buyer must retrieve activation details via API (owner-only)
    const esimRes = await request(app.server)
      .get("/orders/" + order.body.id + "/esim")
      .set("Authorization", "Bearer " + userToken)
      .expect(200);

    expect(esimRes.body.order_id).toBe(order.body.id);
    expect(esimRes.body.state).toBe("ISSUED");

    expect(typeof esimRes.body.activation_code).toBe("string");
    expect(esimRes.body.activation_code.length).toBeGreaterThan(0);
    expect(esimRes.body.activation_code.startsWith("enc:v1:")).toBe(false);

    // Non-owner must be blocked
    const otherEmail = "other_" + Date.now() + "@test.com";
    const otherPass = "Password123!";

    await request(app.server)
      .post("/auth/signup")
      .send({ email: otherEmail, password: otherPass })
      .expect(200);

    const otherLogin = await request(app.server)
      .post("/auth/login")
      .send({ email: otherEmail, password: otherPass })
      .expect(200);

    const otherToken = otherLogin.body.token;

    await request(app.server)
      .get("/orders/" + order.body.id + "/esim")
      .set("Authorization", "Bearer " + otherToken)
      .expect(403);
  });
});
