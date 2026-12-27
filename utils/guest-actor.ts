import { createHmac, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { NextRequest, NextResponse } from "next/server";

export const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function guestActor(request: NextRequest, response: NextResponse, path: "/api/signals" | "/api/feedback") {
  const hash = (value: string) => createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY!)
    .update("musicseule:guest:" + value).digest("hex");
  const header = process.env.TRUSTED_CLIENT_IP_HEADER;
  const ip = header && request.headers.get(header)?.trim();
  if (ip && isIP(ip)) return hash(ip);
  const [id, signature] = request.cookies.get("ms-guest")?.value.split(".") ?? [];
  if (id && uuid.test(id) && hash(id) === signature) return signature;
  const next = randomUUID();
  const actor = hash(next);
  response.cookies.set("ms-guest", next + "." + actor, {
    httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:",
    path, maxAge: 86400,
  });
  return actor;
}
