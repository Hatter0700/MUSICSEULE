import OSS from "ali-oss";
import { ECSRAMRoleCredentialsProvider } from "@alicloud/credentials";

// Imported only by server code and the offline migration command. The provider
// caches short-lived credentials and refreshes them before expiry.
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
  const role = ECSRAMRoleCredentialsProvider.builder().withDisableIMDSv1(true).build();
  async function refreshSTSToken() {
    const { accessKeyId, accessKeySecret, securityToken } = await role.getCredentials();
    if (!securityToken) throw new Error("Missing ECS role token");
    return { accessKeyId, accessKeySecret, stsToken: securityToken };
  }
  return new OSS({
    bucket, ...await refreshSTSToken(), refreshSTSToken, refreshSTSTokenInterval: 60_000,
    region: "oss-cn-hongkong", internal: true, secure: true, authorizationV4: true,
    timeout: 60_000,
  });
}

export const privatePutHeaders = { "x-oss-forbid-overwrite": "true", "Cache-Control": "private, no-store" };
