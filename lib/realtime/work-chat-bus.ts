import { EventEmitter } from "events";

export type WorkChatRealtimeEvent = {
  type:
    | "message"
    | "message_edited"
    | "message_deleted"
    | "read"
    | "subtask_added"
    | "subtask_updated"
    | "access_updated"
    | "work_deleted";
  taskId: number;
  institutionId: number | null;
  participantIds: number[];
  payload: Record<string, unknown>;
  emittedAt: string;
};

const GLOBAL_BUS_KEY = "__work_chat_realtime_bus__";

type GlobalWithWorkChatBus = typeof globalThis & {
  [GLOBAL_BUS_KEY]?: EventEmitter;
};

function getBus(): EventEmitter {
  const g = globalThis as GlobalWithWorkChatBus;
  if (!g[GLOBAL_BUS_KEY]) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(200);
    g[GLOBAL_BUS_KEY] = emitter;
  }
  return g[GLOBAL_BUS_KEY];
}

export function emitWorkChatEvent(event: WorkChatRealtimeEvent): void {
  try {
    getBus().emit("work_chat:event", event);
  } catch {
    // Non-fatal listener emission failure
  }
}

export function subscribeWorkChatEvents(
  listener: (event: WorkChatRealtimeEvent) => void,
): () => void {
  const bus = getBus();
  bus.on("work_chat:event", listener);
  return () => {
    bus.off("work_chat:event", listener);
  };
}
