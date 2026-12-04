import type { Metadata } from "next";
import { AdminApp } from "@/components/admin/AdminApp";

export const metadata: Metadata = { title: "Question library · The Floor" };

export default function AdminPage() {
  return <AdminApp />;
}
