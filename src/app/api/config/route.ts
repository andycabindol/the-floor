import { connection } from "next/server";
import { supabaseEnabled } from "@/server/config";

export async function GET() {
  await connection();
  const supabase = supabaseEnabled() && !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return Response.json(
    {
      realtime: supabase ? "supabase" : "sse",
      supabaseUrl: supabase ? process.env.NEXT_PUBLIC_SUPABASE_URL : null,
      supabaseAnonKey: supabase ? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY : null,
      storage: supabaseEnabled() ? "supabase" : "local",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
