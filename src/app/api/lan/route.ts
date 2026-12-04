import os from "node:os";
import { connection } from "next/server";

/** LAN addresses of this server, so a TV opened on "localhost" can show a QR code phones can reach. */
export async function GET() {
  await connection();
  const ips: string[] = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const iface of list ?? []) {
      if (iface.family === "IPv4" && !iface.internal) ips.push(iface.address);
    }
  }
  ips.sort((a, b) => Number(b.startsWith("192.168.")) - Number(a.startsWith("192.168.")));
  return Response.json({ ips }, { headers: { "Cache-Control": "no-store" } });
}
