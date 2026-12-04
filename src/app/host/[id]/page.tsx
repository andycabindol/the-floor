import type { Metadata } from "next";
import { HostApp } from "@/components/host/HostApp";

export const metadata: Metadata = { title: "Host · The Floor" };

export default async function HostPage({ params }: PageProps<"/host/[id]">) {
  const { id } = await params;
  return <HostApp sessionId={id.toUpperCase()} />;
}
