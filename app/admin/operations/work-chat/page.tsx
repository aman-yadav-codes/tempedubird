import { Suspense } from "react";
import { WorkChatPageView } from "@/components/operations/work-chat-center";

export default function WorkChatPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 h-full min-h-0 rounded-2xl border border-border bg-card animate-pulse" />
      }
    >
      <WorkChatPageView />
    </Suspense>
  );
}
