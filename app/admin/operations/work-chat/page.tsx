import { Suspense } from "react";
import { WorkChatPageView } from "@/components/operations/work-chat-center";

export default function WorkChatPage() {
  return (
    <Suspense
      fallback={
        <div className="h-[calc(100vh-7.5rem)] min-h-[540px] rounded-2xl border border-border bg-card animate-pulse" />
      }
    >
      <WorkChatPageView />
    </Suspense>
  );
}
