import { NodeDetail } from "@/components/wings/NodeDetail";

export default async function NodeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <NodeDetail id={Number(id)} />;
}
