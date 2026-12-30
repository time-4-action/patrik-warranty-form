import { beforeEach, describe, expect, it, vi } from "vitest";

const consume = vi.hoisted(() => vi.fn());
vi.mock("@/lib/rate-limit", () => ({
  consumeSubmissionAttempt: consume,
  getClientIp: () => "127.0.0.1",
  UPLOAD_LIMIT: 40,
  WINDOW_MS: 1000,
}));

vi.stubEnv("S3_ENDPOINT", "http://storage.example.com");
vi.stubEnv("S3_REGION", "hel1");
vi.stubEnv("S3_BUCKET", "bucket");
vi.stubEnv("S3_PUBLIC_BASE", "https://files.example.com");
vi.stubEnv("S3_KEY_PREFIX", "");
vi.stubEnv("S3_ACCESS_KEY_ID", "test");
vi.stubEnv("S3_SECRET_ACCESS_KEY", "test");
const { POST } = await import("@/app/api/upload-url/route");

const ID = "2a1c450b-032e-42c1-849c-ca94f90bbaac";
const ask = (body: object) =>
  POST(
    new Request("http://localhost/api/upload-url", {
      method: "POST",
      body: JSON.stringify({
        submissionId: ID,
        slot: "invoice",
        filename: "scan.PDF",
        contentType: "application/pdf",
        ...body,
      }),
    }),
  );

beforeEach(() => consume.mockReset().mockResolvedValue({ allowed: true }));

describe("POST /api/upload-url", () => {
  it("signs an upload under the claim's folder for every slot of the form", async () => {
    for (const slot of ["invoice", "serial", "full", "closeup", "extra"]) {
      const res = await ask({ slot });
      expect(res.status).toBe(200);
      const { presignedUrl, publicUrl } = await res.json();
      expect(publicUrl).toBe(`https://files.example.com/uploads/warranty/${ID}/${slot}.PDF`);
      expect(new URL(presignedUrl).pathname).toBe(`/bucket/uploads/warranty/${ID}/${slot}.PDF`);
    }
  });

  it.each([
    { submissionId: "../../media" },
    { submissionId: `${ID}/x` },
    { submissionId: [ID, "x"] },
    { slot: "../invoice" },
    { slot: "other" },
    { slot: ["invoice"] },
  ])("refuses a path the form never asks for: %j", async (body) => {
    expect((await ask(body)).status).toBe(400);
    expect(consume).not.toHaveBeenCalled();
  });

  it("keeps only letters and digits of the file ending", async () => {
    const { publicUrl } = await (await ask({ filename: "a.p/../d f" })).json();
    expect(publicUrl).toBe(`https://files.example.com/uploads/warranty/${ID}/invoice.df`);
  });
});
