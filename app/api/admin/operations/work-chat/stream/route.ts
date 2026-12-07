import { NextRequest } from "next/server";
import { db } from "@/lib/db/db";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isWorkChatAllowed } from "@/lib/auth/work-chat-access";
import { ensureWorkChatTables, getAccessibleWorkById } from "@/lib/db/work-chat";
import { subscribeWorkChatEvents, type WorkChatRealtimeEvent } from "@/lib/realtime/work-chat-bus";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  let user;
  try {
    user = await getAuthenticatedUser(req);
  } catch {
    return new Response("Unauthorized", { status: 401 });
  }
  if (!isWorkChatAllowed(user)) {
    return new Response("Forbidden: Work Chat is only available in Business Mode", { status: 403 });
  }

  await ensureWorkChatTables();
  const initialMaxRes = await db
    .query<{ max_id: number }>(`SELECT COALESCE(MAX(id), 0)::int AS max_id FROM work_chat_messages`)
    .catch(() => ({ rows: [{ max_id: 0 }] }));
  let lastSeenDbId = Number(initialMaxRes.rows[0]?.max_id || 0);

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;

      const sendEvent = (eventName: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`),
          );
        } catch {
          closed = true;
        }
      };

      sendEvent("connected", { userId: user.id, connectedAt: new Date().toISOString() });

      const unsubscribe = subscribeWorkChatEvents(async (ev: WorkChatRealtimeEvent) => {
        if (closed) return;
        if (ev.type === "message") {
          const msgObj = ev.payload?.message as { id?: number } | undefined;
          if (msgObj?.id && msgObj.id > lastSeenDbId) {
            lastSeenDbId = msgObj.id;
          }
          const inAudience = ev.participantIds.includes(user.id);
          if (inAudience || (await getAccessibleWorkById(user, ev.taskId))) {
            sendEvent("message", ev);
          }
        } else if (
          ev.type === "message_edited" ||
          ev.type === "message_deleted" ||
          ev.type === "subtask_added" ||
          ev.type === "subtask_updated"
        ) {
          const inAudience = ev.participantIds.includes(user.id);
          if (inAudience || (await getAccessibleWorkById(user, ev.taskId))) {
            sendEvent(ev.type, ev);
          }
        } else if (ev.type === "read" && ev.participantIds.includes(user.id)) {
          sendEvent("read", ev);
        } else if (ev.type === "access_updated") {
          const inAudience = ev.participantIds.includes(user.id);
          if (inAudience || (await getAccessibleWorkById(user, ev.taskId))) {
            sendEvent("access_updated", ev);
          }
        } else if (ev.type === "work_deleted") {
          const isSuper = Boolean((user as { is_super_admin?: boolean })?.is_super_admin);
          const inAudience = ev.participantIds.includes(user.id);
          if (inAudience || isSuper) {
            sendEvent("work_deleted", ev);
          }
        }
      });

      // Fallback multi-worker check every 2 seconds in case another worker wrote a message
      const dbPollTimer = setInterval(async () => {
        if (closed) return;
        try {
          const newRes = await db.query(
            `SELECT m.*, t.title AS task_title, t.status AS task_status
             FROM work_chat_messages m
             JOIN operations_tasks t ON t.id = m.task_id
             WHERE m.id > $1
             ORDER BY m.id ASC
             LIMIT 20`,
            [lastSeenDbId],
          );
          for (const row of newRes.rows) {
            const msgId = Number(row.id);
            if (msgId > lastSeenDbId) lastSeenDbId = msgId;
            const access = await getAccessibleWorkById(user, Number(row.task_id));
            if (access) {
              sendEvent("message", {
                type: "message",
                taskId: Number(row.task_id),
                institutionId: row.institution_id ?? null,
                participantIds: [user.id],
                payload: {
                  message: row,
                  taskTitle: row.task_title,
                  taskStatus: row.task_status,
                },
                emittedAt: new Date().toISOString(),
              } satisfies WorkChatRealtimeEvent);
            }
          }
        } catch {
          // Ignore transient DB poll errors
        }
      }, 2000);

      const keepAliveTimer = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(": keep-alive\n\n"));
        } catch {
          closed = true;
        }
      }, 15000);

      const cleanup = () => {
        if (closed) return;
        closed = true;
        unsubscribe();
        clearInterval(dbPollTimer);
        clearInterval(keepAliveTimer);
        try {
          controller.close();
        } catch {
          // Already closed
        }
      };

      req.signal.addEventListener("abort", cleanup);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
