import { DisplayApp } from "@/components/display/DisplayApp";

export const metadata = { title: "The Floor — Display" };

export default async function DisplayPage({ params }: PageProps<"/display/[id]">) {
  const { id } = await params;
  return <DisplayApp sessionId={id.toUpperCase()} />;
}
