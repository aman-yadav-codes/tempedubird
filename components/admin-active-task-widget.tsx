"use client";

import React, { useEffect, useState, useMemo, useCallback, useRef } from "react";
import { useAuthStore } from "@/store";
import { toast } from "sonner";
import {
  Square,
  Clock,
  Briefcase,
  Play,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { toRoleRoutePath } from "@/lib/auth/role-routes";
import { captureBrowserLocation, BrowserLocation } from "@/app/lib/geolocation";
import { isSubtaskRunningForUser, stopUserSessionOnSubtask } from "@/lib/operations/work-for-helpers";

interface SubTask {
  id: string | number;
  title: string;
  status: string;
  price?: string | number;
  assigned_employee_id?: number | string | null;
  started_at?: string | null;
  stopped_at?: string | null;
}

interface TaskItem {
  id: number;
  title: string;
  status: string;
  urgency?: string;
  started_at?: string | null;
  stopped_at?: string | null;
  sub_tasks?: SubTask[];
  history?: any[];
  assigned_employee_id?: number | string | null;
  assigned_employees?: any[];
  created_by?: number | string | null;
}

function normalizeStatus(s?: string): string {
  const norm = String(s || "").toLowerCase().trim();
  if (norm === "in_progress" || norm === "inprogress") return "in_progress";
  if (norm === "under_review" || norm === "underreview") return "under_review";
  if (norm === "completed" || norm === "done") return "completed";
  if (norm === "cancelled" || norm === "canceled") return "cancelled";
  return "pending";
}

function formatDuration(totalSeconds: number): string {
  if (isNaN(totalSeconds) || totalSeconds < 0) return "00:00:00";
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function AdminActiveTaskWidget() {
  const { user, accessToken } = useAuthStore();
  const pathname = usePathname();

  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isOperating, setIsOperating] = useState<boolean>(false);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const lastFetchedAtRef = useRef<number>(0);

  // Fetch tasks assigned to current user
  const fetchTasks = useCallback(async () => {
    if (!accessToken) return;
    lastFetchedAtRef.current = Date.now();
    try {
      const res = await fetch("/api/admin/operations/tasks?scope=me&employee_id=me&lite=1", {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.tasks)) {
        setTasks(data.tasks);
      }
    } catch (err) {
      console.error("[AdminActiveTaskWidget] Error fetching tasks:", err);
    } finally {
      setIsLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  // Listen to custom cross-component event and window focus
  useEffect(() => {
    const handleTaskUpdated = () => {
      if (document.visibilityState === "visible") {
        fetchTasks();
      }
    };
    const handleFocus = () => {
      if (document.visibilityState === "visible" && Date.now() - lastFetchedAtRef.current >= 15_000) {
        fetchTasks();
      }
    };

    window.addEventListener("task-status-updated", handleTaskUpdated);
    window.addEventListener("focus", handleFocus);

    // Periodic sync every 60s when tab is visible
    const pollInterval = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchTasks();
      }
    }, 60000);

    return () => {
      window.removeEventListener("task-status-updated", handleTaskUpdated);
      window.removeEventListener("focus", handleFocus);
      clearInterval(pollInterval);
    };
  }, [fetchTasks]);

  // Find currently running active subtask or task started strictly by the CURRENT USER ONLY
  const activeInfo = useMemo(() => {
    if (!user?.id) return null;
    const currentUserIdStr = String(user.id);
    const currentUserNameLower = (((user as any)?.name || (user as any)?.full_name) || "").toLowerCase().trim();

    const matchesCurrentUser = (uid?: unknown, uname?: unknown): boolean => {
      if (uid != null && String(uid).trim() !== "") {
        return String(uid).trim() === currentUserIdStr;
      }
      if (typeof uname === "string" && uname.trim() && currentUserNameLower) {
        return uname.toLowerCase().trim() === currentUserNameLower;
      }
      return false;
    };

    const isRunningForMe = (sub: SubTask, t: TaskItem): boolean => {
      if (user?.id && isSubtaskRunningForUser(sub, user.id)) {
        return true;
      }
      if (sub && typeof (sub as any).user_sessions === "object" && (sub as any).user_sessions && Object.keys((sub as any).user_sessions).length > 0) {
        return false;
      }
      if (normalizeStatus(sub.status) !== "in_progress") return false;

      // 1. Explicit starter recorded on the subtask
      if ((sub as any).started_by_id || (sub as any).started_by_name) {
        return matchesCurrentUser((sub as any).started_by_id, (sub as any).started_by_name);
      }

      // 2. Fallback only to task history for an explicit start event by this user on this subtask
      if (Array.isArray(t.history)) {
        const events = t.history
          .filter(
            (h: any) =>
              String(h.subtask_id ?? "") === String(sub.id) &&
              (h.action === "started" ||
                h.action === "stopped" ||
                (h.action === "work_updated" &&
                  (h.new_status === "in_progress" || h.new_status === "pending")))
          )
          .sort((a: any, b: any) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());

        const latest = events[0];
        if (latest && (latest.action === "started" || latest.new_status === "in_progress")) {
          return matchesCurrentUser(latest.user_id, latest.user_name);
        }
      }

      return false;
    };

    // Priority 1: Subtask in_progress strictly started by THIS user
    for (const t of tasks) {
      const subs = Array.isArray(t.sub_tasks) ? t.sub_tasks : [];
      const myRunningSub = subs.find((s) => isRunningForMe(s, t));
      if (myRunningSub) {
        return {
          task: t,
          subtask: myRunningSub,
        };
      }
    }

    // Priority 2: Parent task in_progress strictly started by THIS user (never claim another user's subtask)
    for (const t of tasks) {
      if (normalizeStatus(t.status) !== "in_progress") continue;
      const subs = Array.isArray(t.sub_tasks) ? t.sub_tasks : [];
      const hasAnyRunningSub = subs.some((s) => normalizeStatus(s.status) === "in_progress");
      if (hasAnyRunningSub) continue;

      if ((t as any).started_by_id || (t as any).started_by_name) {
        if (matchesCurrentUser((t as any).started_by_id, (t as any).started_by_name)) {
          return { task: t, subtask: null };
        }
        continue;
      }

      if (Array.isArray(t.history)) {
        const taskEvents = t.history
          .filter((h: any) => !h.subtask_id && (h.action === "started" || h.action === "stopped"))
          .sort((a: any, b: any) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());
        const latestTaskEvent = taskEvents[0];
        if (latestTaskEvent && latestTaskEvent.action === "started" && matchesCurrentUser(latestTaskEvent.user_id, latestTaskEvent.user_name)) {
          return { task: t, subtask: null };
        }
      }
    }

    return null;
  }, [tasks, user]);

  const activeTask = activeInfo?.task ?? null;
  const activeSubtask = activeInfo?.subtask ?? null;

  // Running elapsed timer calculation
  useEffect(() => {
    if (!activeTask) {
      setElapsedSeconds(0);
      return;
    }

    let startTimestamp: number | null = null;

    const mySessionStart =
      user?.id && (activeSubtask as any)?.user_sessions
        ? (activeSubtask as any).user_sessions[String(user.id)]?.started_at
        : null;

    if (mySessionStart) {
      startTimestamp = new Date(mySessionStart).getTime();
    } else if (activeSubtask?.started_at) {
      startTimestamp = new Date(activeSubtask.started_at).getTime();
    }

    if (!startTimestamp && Array.isArray(activeTask.history)) {
      const subStarts = activeTask.history
        .filter(
          (h: any) =>
            h.action === "started" &&
            (!activeSubtask || String(h.subtask_id) === String(activeSubtask.id)) &&
            h.timestamp
        )
        .sort((a: any, b: any) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

      if (subStarts[0]?.timestamp) {
        startTimestamp = new Date(subStarts[0].timestamp).getTime();
      }
    }

    if (!startTimestamp && activeTask.started_at) {
      startTimestamp = new Date(activeTask.started_at).getTime();
    }

    if (!startTimestamp || isNaN(startTimestamp)) {
      startTimestamp = Date.now();
    }

    const calcElapsed = () => Math.max(0, Math.floor((Date.now() - startTimestamp!) / 1000));
    setElapsedSeconds(calcElapsed());

    const interval = setInterval(() => {
      setElapsedSeconds(calcElapsed());
    }, 1000);

    return () => clearInterval(interval);
  }, [activeTask, activeSubtask]);

  // Handle Stop Sub-task / Task
  const handleStopTask = async () => {
    if (!activeTask || isOperating) return;
    setIsOperating(true);

    try {
      let stopLoc: BrowserLocation | null = null;
      try {
        stopLoc = await captureBrowserLocation(2000);
      } catch {}

      const nowIso = new Date().toISOString();
      const myName = (user as any)?.name || (user as any)?.full_name || "User";
      const updatedSubs = Array.isArray(activeTask.sub_tasks)
        ? activeTask.sub_tasks.map((s) => {
            const isMatch = activeSubtask
              ? String(s.id) === String(activeSubtask.id)
              : isSubtaskRunningForUser(s, user?.id) || normalizeStatus(s.status) === "in_progress";
            if (!isMatch) return s;
            if (user?.id) {
              return stopUserSessionOnSubtask(s, user.id, myName, nowIso, "pending");
            }
            return { ...s, status: "pending", stopped_at: nowIso, stopped_by_id: user?.id, stopped_by_name: myName };
          })
        : [];

      const hasOtherRunningSubs = updatedSubs.some((s) => normalizeStatus(s.status) === "in_progress");

      const payload: any = {
        id: activeTask.id,
        status: hasOtherRunningSubs ? "in_progress" : "pending",
        action: "stop_task",
        sub_tasks: updatedSubs,
        stop_location: stopLoc && stopLoc.latitude ? stopLoc : undefined,
      };

      if (activeSubtask) {
        payload.subtask_id = activeSubtask.id;
        payload.subtask_title = activeSubtask.title;
      }

      const res = await fetch("/api/admin/operations/tasks", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const titleLabel = activeSubtask ? `Task: "${activeSubtask.title}"` : `Task: "${activeTask.title}"`;
        toast.success(`${titleLabel} stopped.`);
        await fetchTasks();
        window.dispatchEvent(
          new CustomEvent("task-status-updated", {
            detail: { taskId: activeTask.id, status: "pending" },
          })
        );
      } else {
        const errData = await res.json().catch(() => ({}));
        toast.error(errData.error || "Failed to stop task.");
      }
    } catch (err) {
      console.error("[AdminActiveTaskWidget] Stop error:", err);
      toast.error("Error stopping task.");
    } finally {
      setIsOperating(false);
    }
  };

  const tasksUrl = useMemo(
    () =>
      pathname?.startsWith("/client")
        ? "/client/operations/tasks"
        : pathname?.startsWith("/platformadmin")
          ? "/platformadmin/operations/tasks"
          : toRoleRoutePath("/admin/operations/tasks", user),
    [pathname, user]
  );

  if (!user) return null;

  return (
    <div className="flex items-center gap-2 w-full md:w-auto min-w-0">
      {activeTask ? (
        // ================= ACTIVE RUNNING STATE (SHOWS TASK NAME) =================
        <div className="flex items-center justify-between md:justify-start gap-2 w-full md:w-auto min-w-0 bg-emerald-500/10 dark:bg-emerald-950/40 border border-emerald-500/30 rounded-xl px-2.5 sm:px-3 py-1 shadow-2xs">
          <div className="flex items-center gap-2 min-w-0 flex-1 md:flex-initial">
            {/* Pulsing live status indicator */}
            <span className="relative flex h-2.5 w-2.5 shrink-0" title="Task in progress">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
            </span>

            {/* Task Name (Prominently displayed & linked to Task Board) */}
            <Link
              href={tasksUrl}
              className="flex items-center gap-1.5 min-w-0 pr-1 hover:underline"
              title={activeSubtask ? activeSubtask.title : activeTask.title}
            >
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400 shrink-0">
                Task:
              </span>
              <span className="font-bold text-xs sm:text-sm text-foreground truncate max-w-none md:max-w-[200px] lg:max-w-[280px]">
                {activeSubtask ? activeSubtask.title : activeTask.title}
              </span>
              {activeTask && activeSubtask && (
                <span
                  className="hidden lg:inline-flex text-[11px] text-muted-foreground truncate max-w-[140px]"
                  title={activeTask.title}
                >
                  ({activeTask.title})
                </span>
              )}
            </Link>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Live stopwatch timer */}
            <div className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-background/90 px-2 py-0.5 rounded-md border border-emerald-500/30 shadow-2xs flex items-center gap-1 shrink-0">
              <Clock className="w-3 h-3 text-emerald-500 shrink-0" />
              <span>{formatDuration(elapsedSeconds)}</span>
            </div>

            {/* Stop Button */}
            <Button
              size="sm"
              variant="destructive"
              disabled={isOperating}
              onClick={handleStopTask}
              title="Stop task timer and record duration"
              className="h-7 sm:h-8 px-2.5 text-xs font-bold gap-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg shadow-2xs shrink-0 cursor-pointer transition-all"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>Stop</span>
            </Button>
          </div>
        </div>
      ) : (
        // ================= IDLE STATE =================
        <Link
          href={tasksUrl}
          className="inline-flex items-center justify-center md:justify-start gap-1.5 w-full md:w-auto h-8 px-3 text-xs font-semibold text-muted-foreground hover:text-foreground bg-muted/40 hover:bg-muted/70 rounded-xl border border-dashed transition-all cursor-pointer"
          title="No task currently in progress. Click to open Task Management"
        >
          <span className="w-2 h-2 rounded-full bg-zinc-400 shrink-0" />
          <span>No Active Task</span>
        </Link>
      )}
    </div>
  );
}
