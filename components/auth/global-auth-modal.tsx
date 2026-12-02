"use client";

import React from "react";
import { useAuthStore } from "@/store";
import { AuthModalDialog } from "@/components/auth/auth-modal-dialog";

export function GlobalAuthModal() {
  const authModalOpen = useAuthStore((s) => s.authModalOpen);
  const setAuthModalOpen = useAuthStore((s) => s.setAuthModalOpen);

  return (
    <AuthModalDialog
      open={authModalOpen}
      onOpenChange={(open) => setAuthModalOpen(open)}
      defaultTab="signin"
    />
  );
}
