import type {
  AskReply,
  ContributionDay,
  DailyStat,
  FinishOutcome,
  PlantView,
  Settings,
  Snapshot,
  Task,
  ToolCall,
  ToolResult,
  WidgetLayout,
} from "./types";
import { createPreviewBackend } from "./preview";

const hasTauri =
  typeof window !== "undefined" &&
  "__TAURI_INTERNALS__" in (window as unknown as Record<string, unknown>);

export const isNative = hasTauri;

type Invoker = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;

let invoker: Invoker | null = null;
const preview = hasTauri ? null : createPreviewBackend();

async function nativeInvoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!invoker) {
    const core = await import("@tauri-apps/api/core");
    invoker = core.invoke as Invoker;
  }
  return invoker<T>(command, args);
}

/**
 * Single IPC boundary. In a plain browser (design preview) an in-memory demo
 * backend answers instead, and every snapshot is flagged `native: false` so the
 * UI can say plainly that nothing is saved.
 */
export async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (hasTauri) {
    return nativeInvoke<T>(command, args);
  }
  if (!preview) {
    throw new Error("No backend available");
  }
  return preview.handle<T>(command, args ?? {});
}

export const api = {
  bootstrap: () => call<Snapshot>("bootstrap"),

  createTask: (title: string, estimateMinutes: number | null) =>
    call<Task>("task_create", { title, estimateMinutes, dueAtMs: null }),

  setTaskStatus: (id: string, status: "open" | "done" | "archived") =>
    call<Task>("task_set_status", { id, status }),

  renameTask: (id: string, title: string) => call<Task>("task_rename", { id, title }),

  deleteTask: (id: string) => call<void>("task_delete", { id }),

  startSession: (
    mode: string,
    minutes: number | null,
    intention: string | null,
    taskId: string | null,
  ) => call("session_start", { mode, minutes, intention, taskId }),

  pauseSession: () => call("session_pause"),
  resumeSession: () => call("session_resume"),
  extendSession: (minutes: number) => call("session_extend", { minutes }),
  finishSession: (intentionCompleted: boolean) =>
    call<FinishOutcome>("session_finish", { intentionCompleted }),
  abandonSession: () => call<FinishOutcome>("session_abandon"),

  setSetting: (key: string, value: string) => call<Settings>("settings_set", { key, value }),
  configureEdge: (enabled: boolean, activationPx: number) =>
    call<Settings>("edge_configure", { enabled, activationPx }),
  saveLayout: (items: WidgetLayout[]) => call<WidgetLayout[]>("layout_save", { items }),

  createReminder: (title: string, minutesFromNow: number) =>
    call("reminder_create", { title, atMs: Date.now() + minutesFromNow * 60_000 }),
  cancelReminder: (id: string) => call<void>("reminder_cancel", { id }),

  allowCurrentFocus: () => call<boolean>("focus_allow_current"),

  ask: (text: string) => call<AskReply>("ai_ask", { text }),
  runTool: (callPayload: ToolCall) => call<ToolResult>("ai_tool_execute", { call: callPayload }),

  exportData: () => call<string>("data_export"),
  deleteAll: () => call<void>("data_delete_all"),

  openPanel: () => call<void>("ui_open_panel"),
  closePanel: () => call<void>("ui_close_panel"),
  pin: () => call<void>("ui_pin"),
  unpin: () => call<void>("ui_unpin"),
  hidePeek: () => call<void>("ui_hide_peek"),
};

export type { ContributionDay, DailyStat, PlantView, Snapshot };
