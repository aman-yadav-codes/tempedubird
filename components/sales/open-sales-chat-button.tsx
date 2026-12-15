"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, MessageSquare } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/store";
import { toRoleRoutePath } from "@/lib/auth/role-routes";
import { cn } from "@/lib/utils";

export type SalesChatSourceType = "enquiry" | "booking" | "order";

interface OpenSalesChatButtonProps {
  sourceType: SalesChatSourceType;
  sourceId: string | number;
  label?: string;
  size?: "default" | "sm" | "lg" | "icon";
  variant?: "default" | "outline" | "secondary" | "ghost" | "destructive" | "link";
  className?: string;
  onSuccess?: (taskId: number) => void;
}

export function OpenSalesChatButton({
  sourceType,
  sourceId,
  label = "Chat",
  size = "sm",
  variant = "outline",
  className,
  onSuccess,
}: OpenSalesChatButtonProps) {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const [opening, setOpening] = useState(false);

  const handleOpenChat = async (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (opening) return;

    const normalizedId = String(sourceId ?? "").trim();
    if (!normalizedId) {
      toast.error("Record ID is missing");
      return;
    }

    setOpening(true);
    try {
      const res = await fetch("/api/admin/operations/work-chat/from-sales", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          sourceType,
          sourceId: normalizedId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.taskId) {
        throw new Error(data?.error || "Failed to open chat");
      }

      if (onSuccess) {
        onSuccess(Number(data.taskId));
      }

      const targetBase = toRoleRoutePath("/admin/operations/work-chat", user);
      router.push(`${targetBase}?taskId=${data.taskId}`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not open Work Chat");
    } finally {
      setOpening(false);
    }
  };

  return (
    <Button
      type="button"
      size={size}
      variant={variant}
      disabled={opening}
      onClick={handleOpenChat}
      className={cn("gap-1.5 font-semibold cursor-pointer", className)}
      title={`Open Work Chat for this ${sourceType}`}
    >
      {opening ? <Loader2 className="size-3.5 animate-spin" /> : <MessageSquare className="size-3.5" />}
      {label ? <span>{opening ? "Opening..." : label}</span> : null}
    </Button>
  );
}
