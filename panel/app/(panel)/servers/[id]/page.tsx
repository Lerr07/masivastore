import { Suspense } from "react";
import { ServerDetail } from "@/components/detail/ServerDetail";

// useSearchParams() menuntut Suspense boundary; halaman ini memang dinamis.
export default function ServerDetailPage() {
  return (
    <Suspense fallback={null}>
      <ServerDetail />
    </Suspense>
  );
}
