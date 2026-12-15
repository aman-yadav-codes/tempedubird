"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
} from "react";
import Link from "next/link";
import { Bell, BellOff, CheckCheck, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { io, type Socket } from "socket.io-client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useIsMobile } from "@/hooks/use-mobile";
import { useActiveInstitution } from "@/hooks/use-active-institution";
import { formatIndianRelativeTime } from "@/lib/format-time";
import { readJsonResponse } from "@/lib/api/read-json-response";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store";
import { toRoleRoutePath } from "@/lib/auth/role-routes";
import { hasPermission, isInstitutionAdminUser, isPlatformAdminUser } from "@/lib/auth/permissions";

type NotificationItem = {
  recipient_id: string;
  notification_id: string;
  type: string;
  title: string;
  message: string;
  priority: string;
  entity_type: string | null;
  entity_id: string | null;
  payload: Record<string, unknown>;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
};

type RealtimeNotificationPayload = {
  notification?: {
    id?: string | number;
    type?: string;
    title?: string;
    message?: string;
    priority?: string;
  };
  unreadCount?: number;
  publishedAt?: string;
};

type SectionUpdateItem = {
  key: string;
  group: string;
  groupLabel: string;
  label: string;
  route: string;
  count: number;
};

const criticalTypes = new Set<string>();

function priorityClass(priority: string) {
  if (priority === "high" || priority === "critical") {
    return "border-destructive/30 bg-destructive/5";
  }

  return "border-border bg-card";
}

function priorityLabel(priority: string) {
  if (priority === "high") return "Urgent";
  return priority.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

function notificationHref(item: NotificationItem) {
  if (typeof item.payload?.url === "string") return item.payload.url;
  if (item.type === "fees.payment_request.created") {
    return "/admin/students/fee-management?tab=payment_requests";
  }
  if (item.type === "fees.payment_request.approved") {
    return "/admin/classroom/fees";
  }
  if (item.entity_type === "support_ticket" && item.entity_id) {
    return `/admin/support?ticket=${item.entity_id}`;
  }

  return "/admin/notifications";
}

const NotificationBellButton = forwardRef<
  HTMLButtonElement,
  ComponentProps<typeof Button> & { unreadCount: number }
>(({ unreadCount, className, ...buttonProps }, ref) => {
  return (
    <Button
      ref={ref}
      variant="ghost"
      size="icon-sm"
      aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
      className={cn("relative isolate overflow-visible", unreadCount > 0 && "notification-bell-active", className)}
      {...buttonProps}
    >
      <Bell className="notification-bell-icon size-4" />
      {unreadCount > 0 && (
        <Badge
          aria-label={`${unreadCount} unread notifications`}
          className="absolute -right-1.5 -top-1.5 h-5 min-w-5 rounded-full px-1 text-[10px] leading-none"
        >
          {unreadCount > 99 ? "99+" : unreadCount}
        </Badge>
      )}
    </Button>
  );
});
NotificationBellButton.displayName = "NotificationBellButton";

function NotificationList({
  notifications,
  sectionUpdates,
  loading,
  actionType,
  onMarkAllRead,
  onMarkRead,
  onMute,
  onViewAll,
  onOpenNotification,
  onOpenSectionUpdate,
  toRoleHref,
}: {
  notifications: NotificationItem[];
  sectionUpdates: SectionUpdateItem[];
  loading: boolean;
  actionType: string | null;
  onMarkAllRead: () => void;
  onMarkRead: (notificationId: string) => void;
  onMute: (type: string) => void;
  onViewAll: () => void;
  onOpenNotification: (item: NotificationItem) => void;
  onOpenSectionUpdate: (item: SectionUpdateItem) => void;
  toRoleHref: (url: string) => string;
}) {
  const hasAnyItems = notifications.length > 0 || sectionUpdates.length > 0;
  return (
    <div className="flex max-h-[70vh] flex-col">
      <div className="flex items-start justify-between gap-3 border-b p-4">
        <div>
          <p className="text-sm font-semibold text-foreground">Notifications</p>
          <p className="text-xs text-muted-foreground">New section updates, chats, and alerts</p>
        </div>
        {hasAnyItems && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onMarkAllRead}
            disabled={loading || actionType === "mark_all_read"}
          >
            {actionType === "mark_all_read" ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <CheckCheck className="size-3.5" />
            )}
            Read all
          </Button>
        )}
      </div>

      <div className="min-h-36 overflow-y-auto p-2 space-y-2">
        {sectionUpdates.length > 0 && (
          <div className="space-y-1.5">
            <p className="px-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Section Updates
            </p>
            {sectionUpdates.map((item) => (
              <Link
                key={item.key}
                href={toRoleHref(item.route)}
                onClick={() => onOpenSectionUpdate(item)}
                className="flex items-center justify-between gap-2 rounded-md border bg-card px-3 py-2 text-sm hover:border-primary/40 hover:bg-muted/50 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-muted-foreground truncate">{item.groupLabel}</p>
                  <p className="font-semibold text-foreground truncate">{item.label}</p>
                </div>
                <Badge className="rounded-full bg-rose-600 text-white px-2 py-0.5 text-[11px] font-bold tabular-nums shrink-0">
                  {item.count > 99 ? "99+" : item.count}
                </Badge>
              </Link>
            ))}
          </div>
        )}

        {loading && !hasAnyItems ? (
          <div className="flex h-32 items-center justify-center text-sm text-muted-foreground">
            <Loader2 className="mr-2 size-4 animate-spin" />
            Loading notifications
          </div>
        ) : !hasAnyItems ? (
          <div className="flex h-32 items-center justify-center rounded-md border border-dashed text-sm text-muted-foreground">
            No new notifications.
          </div>
        ) : notifications.length > 0 ? (
          <div className="space-y-2">
            {sectionUpdates.length > 0 && (
              <p className="px-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Inbox Alerts
              </p>
            )}
            {notifications.map((item) => {
              const isCritical = criticalTypes.has(item.type);
              const actionKey = `mute:${item.type}`;
              const readActionKey = `read:${item.notification_id}`;

              return (
                <div
                  key={item.recipient_id}
                  className={cn(
                    "rounded-md border p-3",
                    priorityClass(item.priority),
                    !item.is_read && "ring-1 ring-primary/20"
                  )}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={cn(
                        "mt-1 size-2 shrink-0 rounded-full",
                        item.is_read ? "bg-muted-foreground/30" : "bg-primary"
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            href={toRoleHref(notificationHref(item))}
                            onClick={() => onOpenNotification(item)}
                            className="line-clamp-1 text-sm font-semibold text-foreground hover:text-primary"
                          >
                            {item.title}
                          </Link>
                          <Badge variant="outline" className="mt-1 rounded-md text-[10px]">
                            {priorityLabel(item.priority)}
                          </Badge>
                        </div>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {formatIndianRelativeTime(item.created_at)}
                        </span>
                      </div>
                      <Link
                        href={toRoleHref(notificationHref(item))}
                        onClick={() => onOpenNotification(item)}
                        className="mt-1 block line-clamp-2 text-sm text-muted-foreground hover:text-foreground"
                      >
                        {item.message}
                      </Link>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        {!item.is_read && (
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => onMarkRead(item.notification_id)}
                            disabled={actionType === readActionKey}
                          >
                            {actionType === readActionKey ? (
                              <Loader2 className="size-3 animate-spin" />
                            ) : (
                              <CheckCheck className="size-3" />
                            )}
                            Mark read
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => onMute(item.type)}
                          disabled={actionType === actionKey || isCritical}
                          title={isCritical ? "Critical alerts cannot be muted" : "Mute this notification type"}
                        >
                          {actionType === actionKey ? (
                            <Loader2 className="size-3 animate-spin" />
                          ) : (
                            <BellOff className="size-3" />
                          )}
                          Mute
                        </Button>
                        {item.entity_type && item.entity_id && (
                          <Badge variant="outline" className="rounded-md">
                            {item.entity_type} #{item.entity_id}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>

      <div className="border-t p-3">
        <Button asChild variant="ghost" size="sm" className="w-full justify-center">
          <Link href={toRoleHref("/admin/notifications")} onClick={onViewAll}>
            View all notifications
            <ExternalLink className="size-3.5" />
          </Link>
        </Button>
      </div>
    </div>
  );
}

export function AdminNotificationCenter() {
  const isMobile = useIsMobile();
  const { activeInstitutionId } = useActiveInstitution();
  const { accessToken, user } = useAuthStore();
  const isStudent = user?.role_codes?.includes("student") ?? false;
  const isParentOrCustomer = Boolean(
    user?.role_codes?.includes("parent") || user?.role_codes?.includes("customer")
  );
  const canViewNotifications = isStudent
    ? hasPermission(user, "student.notification.all.view")
    : Boolean(
        hasPermission(user, "notifications.inbox.view") ||
          isInstitutionAdminUser(user) ||
          isPlatformAdminUser(user) ||
          user?.role_codes?.includes("business_owner") ||
          user?.has_business_profile
      );
  const canTrackSections = Boolean(user && !isStudent && !isParentOrCustomer);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [sectionUpdates, setSectionUpdates] = useState<SectionUpdateItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [actionType, setActionType] = useState<string | null>(null);
  const [hasCoarsePointer, setHasCoarsePointer] = useState(false);

  const authHeaders = useMemo(
    () => (accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined),
    [accessToken]
  );

  const activityCountsUrl = useMemo(() => {
    return activeInstitutionId ? `/api/admin/activity-counts?institutionId=${activeInstitutionId}` : "/api/admin/activity-counts";
  }, [activeInstitutionId]);

  const fetchNotifications = useCallback(async () => {
    if (!authHeaders || (!canViewNotifications && !canTrackSections)) return;
    setLoading(true);

    try {
      const [notifRes, activityRes] = await Promise.all([
        canViewNotifications
          ? fetch("/api/admin/notifications?limit=8&unread_only=true", {
              headers: authHeaders,
            }).catch(() => null)
          : Promise.resolve(null),
        canTrackSections
          ? fetch(activityCountsUrl, {
              headers: {
                ...authHeaders,
                ...(activeInstitutionId ? { "x-institution-id": String(activeInstitutionId) } : {}),
              },
              credentials: "include",
              cache: "no-store",
            }).catch(() => null)
          : Promise.resolve(null),
      ]);

      if (notifRes && notifRes.ok) {
        const json = await readJsonResponse<{ data?: NotificationItem[]; unreadCount?: number }>(notifRes);
        setNotifications(json.data ?? []);
        setUnreadCount(json.unreadCount ?? 0);
      }

      if (activityRes && activityRes.ok) {
        const activityJson = await readJsonResponse<{ updates?: SectionUpdateItem[] }>(activityRes);
        const filteredUpdates = (activityJson.updates ?? []).filter(
          (item) => item.key !== "settings.notifications" && item.count > 0
        );
        setSectionUpdates(filteredUpdates);
      }
    } catch {
      // ignore silent background refresh errors
    } finally {
      setLoading(false);
    }
  }, [authHeaders, canViewNotifications, canTrackSections, activityCountsUrl, activeInstitutionId]);

  useEffect(() => {
    const pointerQuery = window.matchMedia("(pointer: coarse)");
    const updatePointer = () => setHasCoarsePointer(pointerQuery.matches);
    updatePointer();
    pointerQuery.addEventListener("change", updatePointer);
    return () => pointerQuery.removeEventListener("change", updatePointer);
  }, []);

  useEffect(() => {
    let lastFetchedAt = 0;
    const triggerFetch = (force = false) => {
      if (!force && Date.now() - lastFetchedAt < 15_000) return;
      lastFetchedAt = Date.now();
      void fetchNotifications();
    };
    const timer = window.setTimeout(() => {
      triggerFetch(true);
    }, 0);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        triggerFetch(true);
      }
    }, 60_000);
    const handleRefresh = (e: Event) => {
      const detail = (e as CustomEvent<{ updates?: SectionUpdateItem[] }>).detail;
      if (Array.isArray(detail?.updates)) {
        const filteredUpdates = detail.updates.filter(
          (item) => item.key !== "settings.notifications" && item.count > 0
        );
        setSectionUpdates(filteredUpdates);
        lastFetchedAt = Date.now();
        return;
      }
      triggerFetch(true);
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        triggerFetch();
      }
    };

    window.addEventListener("admin-activity-counts-updated", handleRefresh);
    window.addEventListener("focus", handleVisibility);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearTimeout(timer);
      window.clearInterval(intervalId);
      window.removeEventListener("admin-activity-counts-updated", handleRefresh);
      window.removeEventListener("focus", handleVisibility);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [fetchNotifications]);

  useEffect(() => {
    const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL;
    if (!socketUrl || !accessToken || !canViewNotifications) return;

    const socket: Socket = io(socketUrl, {
      path: process.env.NEXT_PUBLIC_SOCKET_PATH || "/socket.io",
      auth: { token: accessToken },
      transports: ["websocket", "polling"],
    });

    socket.on("notification:new", (payload: RealtimeNotificationPayload) => {
      const notification = payload.notification;
      if (!notification?.id || !notification.title || !notification.message || !notification.type) {
        void fetchNotifications();
        return;
      }

      const notificationId = String(notification.id);
      const nextItem: NotificationItem = {
        recipient_id: `realtime:${notificationId}`,
        notification_id: notificationId,
        type: notification.type,
        title: notification.title,
        message: notification.message,
        priority: notification.priority || "normal",
        entity_type: null,
        entity_id: null,
        payload: {},
        is_read: false,
        read_at: null,
        created_at: payload.publishedAt || new Date().toISOString(),
      };

      setNotifications((current) => {
        if (current.some((item) => item.notification_id === notificationId)) return current;
        return [nextItem, ...current].slice(0, 8);
      });
      setUnreadCount((current) =>
        Number.isInteger(payload.unreadCount) ? Number(payload.unreadCount) : current + 1
      );
      window.dispatchEvent(
        new CustomEvent("admin-activity-counts-updated", { detail: { refresh: true } })
      );
    });

    socket.on("connect_error", () => {
      socket.disconnect();
    });

    return () => {
      socket.disconnect();
    };
  }, [accessToken, canViewNotifications, fetchNotifications]);

  useEffect(() => {
    if (!open) return;

    const timer = window.setTimeout(() => {
      void fetchNotifications();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [open, fetchNotifications]);

  async function markAllRead() {
    if (!authHeaders) return;
    setActionType("mark_all_read");

    try {
      const requests: Array<Promise<Response>> = [];
      if (canViewNotifications && unreadCount > 0) {
        requests.push(
          fetch("/api/admin/notifications", {
            method: "PATCH",
            headers: {
              ...authHeaders,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ action: "mark_all_read" }),
          })
        );
      }
      if (canTrackSections) {
        requests.push(
          fetch(activityCountsUrl, {
            method: "POST",
            headers: {
              ...authHeaders,
              "Content-Type": "application/json",
              ...(activeInstitutionId ? { "x-institution-id": String(activeInstitutionId) } : {}),
            },
            credentials: "include",
            body: JSON.stringify({ markAll: true }),
          })
        );
      }

      await Promise.all(requests);
      setUnreadCount(0);
      setNotifications([]);
      setSectionUpdates([]);
      window.dispatchEvent(new CustomEvent("admin-activity-counts-updated"));
      toast.success("All notifications marked as read.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to mark notifications read");
    } finally {
      setActionType(null);
    }
  }

  async function markRead(notificationId: string) {
    if (!authHeaders) return;
    setActionType(`read:${notificationId}`);

    try {
      const res = await fetch("/api/admin/notifications", {
        method: "PATCH",
        headers: {
          ...authHeaders,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "mark_read",
          notification_id: Number(notificationId),
        }),
      });
      const json = await readJsonResponse<{ error?: string }>(res);

      if (!res.ok) {
        throw new Error(json.error ?? "Failed to mark notification read");
      }

      setNotifications((current) =>
        current.filter((item) => item.notification_id !== notificationId)
      );
      setUnreadCount((current) => Math.max(0, current - 1));
      toast.success("Notification marked as read.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to mark notification read");
    } finally {
      setActionType(null);
    }
  }

  async function muteType(type: string) {
    if (!authHeaders) return;
    if (criticalTypes.has(type)) {
      toast.info("Critical alerts cannot be muted.");
      return;
    }

    setActionType(`mute:${type}`);

    try {
      const res = await fetch("/api/admin/notification-preferences", {
        method: "PATCH",
        headers: {
          ...authHeaders,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          notification_type: type,
          is_enabled: false,
        }),
      });
      const json = await readJsonResponse<{ error?: string }>(res);

      if (!res.ok) {
        throw new Error(json.error ?? "Failed to mute notification type");
      }

      toast.success(`${type} notifications muted.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to mute notification type");
    } finally {
      setActionType(null);
    }
  }

  function openNotification(item: NotificationItem) {
    setOpen(false);
    if (!item.is_read) {
      void markRead(item.notification_id);
    }
  }

  function openSectionUpdate(item: SectionUpdateItem) {
    setOpen(false);
    setSectionUpdates((prev) => prev.filter((entry) => entry.key !== item.key));
    if (authHeaders) {
      void fetch(activityCountsUrl, {
        method: "POST",
        headers: {
          ...authHeaders,
          "Content-Type": "application/json",
          ...(activeInstitutionId ? { "x-institution-id": String(activeInstitutionId) } : {}),
        },
        credentials: "include",
        body: JSON.stringify({ sectionKeys: [item.key] }),
      })
        .then(() => {
          window.dispatchEvent(new CustomEvent("admin-activity-counts-updated"));
        })
        .catch(() => {});
    }
  }

  if (!canViewNotifications && !canTrackSections) return null;

  const sectionUpdatesTotal = sectionUpdates.reduce((sum, item) => sum + item.count, 0);
  const totalBellUnreadCount = unreadCount + sectionUpdatesTotal;

  const content = (
    <NotificationList
      notifications={notifications}
      sectionUpdates={sectionUpdates}
      loading={loading}
      actionType={actionType}
      onMarkAllRead={markAllRead}
      onMarkRead={markRead}
      onMute={muteType}
      onViewAll={() => setOpen(false)}
      onOpenNotification={openNotification}
      onOpenSectionUpdate={openSectionUpdate}
      toRoleHref={(url) => toRoleRoutePath(url, user)}
    />
  );

  if (isMobile && hasCoarsePointer) {
    return (
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerTrigger asChild>
          <NotificationBellButton unreadCount={totalBellUnreadCount} />
        </DrawerTrigger>
        <DrawerContent>
          <DrawerHeader className="sr-only">
            <DrawerTitle>Notifications</DrawerTitle>
            <DrawerDescription>New support messages and updates</DrawerDescription>
          </DrawerHeader>
          {content}
          <DrawerFooter className="sr-only" />
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
      <DropdownMenuTrigger asChild>
        <NotificationBellButton unreadCount={totalBellUnreadCount} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-[380px] p-0">
        {content}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
