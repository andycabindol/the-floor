import "server-only";
import path from "node:path";

export const config = {
  supabaseUrl: process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  dataDir: path.resolve(/*turbopackIgnore: true*/ process.env.FLOOR_DATA_DIR ?? ".data"),
  adminPassword: process.env.ADMIN_PASSWORD ?? "",
};

export function supabaseEnabled(): boolean {
  return Boolean(config.supabaseUrl && config.serviceRoleKey);
}
