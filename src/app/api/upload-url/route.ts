import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  consumeSubmissionAttempt,
  getClientIp,
  UPLOAD_LIMIT,
  WINDOW_MS,
} from "@/lib/rate-limit";
import { s3, S3_BUCKET, S3_KEY_PREFIX, S3_PUBLIC_BASE } from "@/lib/s3";

export const runtime = "nodejs";

// What the form sends (WarrantyForm.tsx, handleSubmit). Both become part of the storage path.
const SUBMISSION_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const SLOTS = ["invoice", "serial", "full", "closeup", "extra"];

export async function POST(request: Request) {
  const { submissionId, slot, filename, contentType } = await request.json();

  if (!submissionId || !slot || !filename || !contentType) {
    return Response.json(
      { error: "submissionId, slot, filename and contentType required" },
      { status: 400 },
    );
  }

  if (!SUBMISSION_ID.test(String(submissionId)) || !SLOTS.includes(slot)) {
    return Response.json({ error: "Invalid submissionId or slot" }, { status: 400 });
  }

  const ip = getClientIp(request.headers);
  const rl = await consumeSubmissionAttempt(`upload:${ip}`, UPLOAD_LIMIT, WINDOW_MS);
  if (!rl.allowed) {
    return Response.json(
      {
        error: "rate-limited",
        limit: rl.limit,
        retryAfterSeconds: rl.retryAfterSeconds,
      },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      },
    );
  }

  const ext = String(filename).split(".").pop()!.replace(/[^a-z0-9]/gi, "").slice(0, 10);
  const key = `${S3_KEY_PREFIX}/${submissionId}/${slot}.${ext}`;

  const command = new PutObjectCommand({
    Bucket: S3_BUCKET,
    Key: key,
    ContentType: contentType,
  });

  const presignedUrl = await getSignedUrl(s3, command, { expiresIn: 300 });
  const publicUrl = `${S3_PUBLIC_BASE}/${key}`;

  return Response.json({ presignedUrl, publicUrl });
}
