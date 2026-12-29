import net from "node:net";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { WarrantyPayload } from "@/types/warranty";

// Connections to Postgres that break at the worst moment. Needs a real server:
//   TEST_DATABASE_URL=postgres://postgres:test@127.0.0.1:5432/postgres npm test
// The test makes its own database there and drops it. Without the variable it is skipped.
const SERVER = process.env.TEST_DATABASE_URL;

vi.mock("@/lib/google-sheets", () => ({ appendWarrantyRow: vi.fn(async () => {}) }));
vi.mock("@/lib/mail", () => ({ sendMail: vi.fn(async () => {}) }));

import { getSql, migrate } from "@/lib/db";
import { sendMail } from "@/lib/mail";
import { consumeSubmissionAttempt } from "@/lib/rate-limit";
import { findWarrantyBySubmissionId, insertWarrantyDoc } from "@/lib/warranty-store";
import { POST } from "@/app/api/warranty/route";

const POOL = 5; // max in src/lib/db.ts
const LOSSES = POOL * 2 + 2;

type Cut =
  | "before" // the server never sees the message
  | "sent" // the server gets it, the connection breaks at the same time
  | "reply"; // the server has done it, its answer is lost

/** TCP proxy in front of Postgres that breaks the connection carrying `marker`. */
class CuttingProxy {
  cuts = 0;
  private plan: { marker: Buffer; how: Cut } | null = null;
  private bytesLeft = Infinity;
  private server = net.createServer((client) => this.accept(client));

  constructor(private target: { host: string; port: number }) {}

  async listen(): Promise<number> {
    await new Promise<void>((r) => this.server.listen(0, "127.0.0.1", r));
    return (this.server.address() as net.AddressInfo).port;
  }
  close() {
    this.server.close();
  }
  cutOn(marker: string, how: Cut) {
    this.plan = { marker: Buffer.from(marker), how };
  }
  /** Breaks one connection after the server has sent this many more bytes. */
  cutAfterBytes(n: number) {
    this.bytesLeft = n;
  }

  private accept(client: net.Socket) {
    const server = net.connect(this.target);
    let dropReply = false;
    const end = () => {
      client.destroy();
      server.destroy();
    };
    const cut = () => {
      this.cuts++;
      client.resetAndDestroy();
      server.destroy();
    };
    client.on("data", (d) => {
      const plan = this.plan;
      if (!plan || !d.includes(plan.marker)) return void server.write(d);
      this.plan = null;
      if (plan.how === "before") return cut();
      if (plan.how === "reply") dropReply = true;
      server.write(d, () => plan.how === "sent" && cut());
    });
    server.on("data", (d) => {
      if (dropReply) return cut();
      this.bytesLeft -= d.length;
      if (this.bytesLeft < 0) {
        this.bytesLeft = Infinity;
        client.write(d.subarray(0, d.length >> 1), cut);
        return;
      }
      client.write(d);
    });
    for (const s of [client, server]) s.on("error", end).on("close", end);
  }
}

const claim = (submissionId: string, problemDescription = "Crack near the mast track."): WarrantyPayload => ({
  submissionId,
  name: "Ana",
  surname: "Test",
  company: "",
  email: "ana@example.com",
  phone: "",
  typeOfPartner: "End customer",
  address: "",
  invoiceNumber: "INV-1",
  invoiceIssuedBy: "",
  dateOfPurchase: "2026-01-02",
  countryOfPurchase: "Slovenia",
  sku: "",
  ean: "",
  productName: "Board",
  productCategory: "Board",
  serialNumber: "SN1",
  dateOfFailure: "2026-02-03",
  daysOfUse: "5",
  problemDescription,
  fileUrls: { invoice: "i", serial: "s", full: "f", closeup: "c", extra: "" },
  dataPolicyAccepted: true,
});

describe.skipIf(!SERVER)("a lost Postgres connection", () => {
  const dbName = `warranty_loss_${process.pid}`;
  let server: postgres.Sql; // the server's own database, to create and drop ours
  let direct: postgres.Sql; // our database without the proxy: what is really stored
  let proxy: CuttingProxy;

  beforeAll(async () => {
    server = postgres(SERVER!, { max: 1, onnotice: () => {} });
    await server.unsafe(`CREATE DATABASE ${dbName}`);
    const url = new URL(SERVER!);
    url.pathname = `/${dbName}`;
    direct = postgres(url.href, { max: 2 });
    proxy = new CuttingProxy({ host: url.hostname, port: Number(url.port || 5432) });
    const port = await proxy.listen();
    url.hostname = "127.0.0.1";
    url.port = String(port);
    process.env.DATABASE_URL = url.href;
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await migrate();
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await getSql().end({ timeout: 2 });
    await direct?.end({ timeout: 2 });
    proxy?.close();
    await server?.unsafe(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
    await server?.end({ timeout: 2 });
  });

  beforeEach(() => {
    proxy.cuts = 0;
    vi.mocked(sendMail).mockClear();
  });

  const stored = async (id: string) =>
    (await direct`SELECT 1 FROM warranty WHERE submission_id = ${id}`).length === 1;

  let ip = 0;
  const submit = (id: string) => {
    const address = `192.0.2.${++ip}`;
    return {
      address,
      send: () =>
        POST(
          new Request("http://localhost/api/warranty", {
            method: "POST",
            headers: { "x-real-ip": address },
            body: JSON.stringify(claim(id)),
          }),
        ),
    };
  };

  async function worksAgain() {
    // More at once than the pool has places, so a blocked place would show up as a hang.
    const ids = Array.from({ length: POOL * 3 }, () => crypto.randomUUID());
    const answers = await Promise.all(ids.map((id) => submit(id).send()));
    expect(answers.map((a) => a.status)).toEqual(ids.map(() => 200));
    for (const id of ids) expect(await stored(id)).toBe(true);
  }

  it.each<Cut>(["before", "sent", "reply"])("inside the rate-limit transaction (%s)", async (how) => {
    for (let i = 0; i < LOSSES; i++) {
      const key = `loss:${how}:${i}`;
      proxy.cutOn(`rl:${key}`, how);
      await expect(consumeSubmissionAttempt(key)).rejects.toThrow();
      expect((await direct`SELECT 1 FROM rate_limit_attempt WHERE key = ${key}`).length).toBe(0);
    }
    expect(proxy.cuts).toBe(LOSSES);
    await worksAgain();
  });

  it("at COMMIT: the transaction is not reported as done", async () => {
    for (let i = 0; i < LOSSES; i++) {
      proxy.cutOn("commit\0", "before");
      await expect(consumeSubmissionAttempt(`commit:${i}`)).rejects.toThrow();
    }
    expect(proxy.cuts).toBe(LOSSES);
    await worksAgain();
  });

  it.each<Cut>(["before", "sent", "reply"])(
    "while a claim is saved (%s): the customer is not told it was saved",
    async (how) => {
      for (let i = 0; i < LOSSES; i++) {
        const id = crypto.randomUUID();
        const { send } = submit(id);
        proxy.cutOn(id, how);
        const res = await send();
        const body = await res.json();
        expect(res.status).toBe(500);
        expect(body.ok).toBeUndefined();
        if (how === "before") expect(await stored(id)).toBe(false);
      }
      expect(proxy.cuts).toBe(LOSSES);
      expect(sendMail).not.toHaveBeenCalled();
      await worksAgain();
    },
  );

  it("while large claims are read: an error or the right claim, never another one", async () => {
    const ids = Array.from({ length: 20 }, () => crypto.randomUUID());
    const text = (id: string) => id.repeat(Math.ceil(150_000 / id.length));
    for (const id of ids) await insertWarrantyDoc(claim(id, text(id)), "2026-10-01 10:00:00");

    let failed = 0;
    for (let i = 0; i < LOSSES; i++) {
      proxy.cutAfterBytes(40_000 + i * 97_001);
      const results = await Promise.allSettled(ids.map((id) => findWarrantyBySubmissionId(id)));
      results.forEach((r, n) => {
        if (r.status === "rejected") return void failed++;
        expect(r.value?.submissionId).toBe(ids[n]);
        expect(r.value?.problemDescription === text(ids[n])).toBe(true);
      });
    }
    expect(proxy.cuts).toBe(LOSSES);
    expect(failed).toBeGreaterThan(0);
    await worksAgain();
  });
});
