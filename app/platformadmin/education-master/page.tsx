import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import { EducationMasterHub } from "@/components/platform-admin/education-master/education-master-hub";

export default function PlatformAdminEducationMasterPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-64 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      }
    >
      <EducationMasterHub />
    </Suspense>
  );
}
