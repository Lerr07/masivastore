import { ServerDetail } from "@/components/wings/ServerDetail";

export default async function ServerDetailPage({ params }: { params: Promise<{ uuid: string }> }) {
  const { uuid } = await params;
  return <ServerDetail uuid={uuid} />;
}
