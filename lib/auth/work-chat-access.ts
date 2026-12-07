import { getAppMode, isBusinessDeployment, isPlatformDeployment } from "@/lib/deployment/app-mode";
import {
  isClientUser,
  isCustomerUser,
  isInstitutionAdminUser,
  isParentUser,
  isPlatformAdminUser,
  isStaffUser,
  isStudentUser,
} from "@/lib/auth/permissions";

type WorkChatUser =
  | (Parameters<typeof isPlatformAdminUser>[0] &
      Parameters<typeof isInstitutionAdminUser>[0] &
      Parameters<typeof isStaffUser>[0] &
      Parameters<typeof isClientUser>[0] &
      Parameters<typeof isCustomerUser>[0] &
      Parameters<typeof isStudentUser>[0] &
      Parameters<typeof isParentUser>[0])
  | null
  | undefined;

export function isWorkChatAllowed(
  user: WorkChatUser,
  pathname?: string | null,
): boolean {
  if (!user) return false;
  if (pathname?.startsWith("/platformadmin") && isPlatformAdminUser(user)) return true;
  // Everyone (including customers, students, parents, staff, clients, business owners) can see the chat feature;
  // actual participation per chat is gated by assignment, approval, or share-link access mode.
  return true;
}
