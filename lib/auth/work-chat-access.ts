import { isBusinessDeployment, isPlatformDeployment } from "@/lib/deployment/app-mode";
import { isParentUser, isPlatformAdminUser, isStudentUser } from "@/lib/auth/permissions";

type WorkChatUser =
  | (Parameters<typeof isPlatformAdminUser>[0] &
      Parameters<typeof isStudentUser>[0] &
      Parameters<typeof isParentUser>[0])
  | null
  | undefined;

export function isWorkChatAllowed(
  user: WorkChatUser,
  pathname?: string | null,
): boolean {
  if (!isBusinessDeployment() || isPlatformDeployment()) return false;
  if (pathname?.startsWith("/platformadmin")) return false;
  if (isPlatformAdminUser(user)) return false;
  if (isStudentUser(user) || isParentUser(user)) return false;
  return true;
}
