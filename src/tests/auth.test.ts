import request from "supertest";
import { buildTestApp, closeTestApp } from "./_helpers/testApp.js";
import { cleanupTestHandles } from "./_helpers/testCleanup.js";

describe("Auth", () => {
  let app: any;

  beforeAll(async () => {
    app = await buildTestApp();
  });

  afterAll(async () => {
    await closeTestApp(app);
    await cleanupTestHandles();
  });

  it("GET /me works with token", async () => {
    const email = `user_${Date.now()}@test.com`;
    const password = "Password123!";

    await request(app.server).post("/auth/signup").send({ email, password }).expect(200);

    const login = await request(app.server).post("/auth/login").send({ email, password }).expect(200);

    const token = login.body?.token;
    expect(typeof token).toBe("string");

    const me = await request(app.server).get("/me").set("Authorization", `Bearer ${token}`).expect(200);

    expect(me.body.email).toBe(email);
  });
});
