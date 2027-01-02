import OSS from "ali-oss";
import { ECSRAMRoleCredentialsProvider } from "@alicloud/credentials";

// Server routes and the offline migration command only.
let client: Promise<OSS> | undefined;
export function hongKongBucket() {
  return client ??= connect().catch(error => {
    client = undefined;
    throw error;
  });
}

async function connect() {
  const bucket = process.env.OSS_BUCKET;
  if (!bucket || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)) {
    throw new Error("Invalid OSS_BUCKET");
  }
  const common = {
    bucket, region: "oss-cn-hongkong", secure: true, authorizationV4: true, timeout: 60_000,
  };
  const mode = process.env.OSS_AUTH_MODE || "ecs";
  if (mode === "ram") {
    // External hosts cannot use ECS metadata or the VPC-only endpoint.
    const accessKeyId = process.env.OSS_ACCESS_KEY_ID?.trim();
    const accessKeySecret = process.env.OSS_ACCESS_KEY_SECRET?.trim();
    if (!accessKeyId || !accessKeySecret) throw new Error("Missing OSS RAM credentials");
    return new OSS({ ...common, internal: false, accessKeyId, accessKeySecret });
  }
  if (mode !== "ecs") throw new Error("Invalid OSS_AUTH_MODE");
  const role = ECSRAMRoleCredentialsProvider.builder().withDisableIMDSv1(true).build();
  async function refreshSTSToken() {
    const { accessKeyId, accessKeySecret, securityToken } = await role.getCredentials();
    if (!securityToken) throw new Error("Missing ECS role token");
    return { accessKeyId, accessKeySecret, stsToken: securityToken };
  }
  return new OSS({
    ...common, internal: true, ...await refreshSTSToken(), refreshSTSToken, refreshSTSTokenInterval: 60_000,
  });
}

export const privatePutHeaders = { "x-oss-forbid-overwrite": "true", "Cache-Control": "private, no-store" };
