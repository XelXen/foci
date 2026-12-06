/**
 * Browser-only demo backend for designing the interface without Tauri.
 * It is deliberately small, in-memory, and labelled in the UI: nothing here is
 * persisted and no statistics or growth are invented.
 */
import type {
  AskReply,
  ContributionDay,
  DailyStat,
  PlantView,
  SessionView,
  Settings,
  Snapshot,
  Task,
  ToolCall,
  ToolResult,
  WidgetLayout,
} from "./types";

const DEMO_TASK_ID = "preview-task";

const defaultSettings: Settings = {
  edgeEnabled: true,
  edgeActivationPx: 14,
  edgePosition: "right",
  dailyTargetMinutes: 90,
  reducedMotion: "system",
  observationEnabled: false,
  excludedApps: "",
  foregroundTitles: false,
  notificationsEnabled: true,
  sleepBehavior: "wall_clock",
};

const emptyActivity = {
  foregroundApp: null,
  excludedAppSeconds: 0,
  idleSeconds: 0,
  sampledAtMs: 0,
};

const plant: PlantView = {
  species: "fern",
  growthPoints: 0,
  vitality: 100,
  stage: "seed",
  stageIndex: 0,
  nextStageAt: 90,
  stageProgress: 0,
  dormant: false,
  strictMode: false,
  dailyPointCap: 300,
};

function emptyDay(): DailyStat {
  const now = new Date();
  return {
    dateKey: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`,
    focusedSeconds: 0,
    sessionsCompleted: 0,
    intentionsCompleted: 0,
    pointsEarned: 0,
    targetSeconds: defaultSettings.dailyTargetMinutes * 60,
  };
}

function contributionWindow(days: number): ContributionDay[] {
  const out: ContributionDay[] = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = new Date(today.getTime() - i * 86_400_000);
    out.push({
      dateKey: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`,
      focusedSeconds: 0,
      level: 0,
      targetSeconds: defaultSettings.dailyTargetMinutes * 60,
    });
  }
  return out;
}

export function createPreviewBackend() {
  let settings = { ...defaultSettings };
  let tasks: Task[] = [
    {
      id: DEMO_TASK_ID,
      title: "Preview the edge interaction",
      notes: null,
      status: "open",
      priority: 0,
      estimateMinutes: 25,
      dueAtMs: null,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
      completedAtMs: null,
      sortOrder: 0,
    },
  ];
  let session: SessionView | null = null;
  let layout: WidgetLayout[] = [
    { widgetId: "now", position: 0, isVisible: true },
    { widgetId: "tasks", position: 1, isVisible: true },
    { widgetId: "timer", position: 2, isVisible: true },
    { widgetId: "garden", position: 3, isVisible: true },
    { widgetId: "progress", position: 4, isVisible: true },
    { widgetId: "ask", position: 5, isVisible: true },
  ];

  function snapshot(): Snapshot {
    const now = Date.now();
    const today = emptyDay();
    const elapsed = session ? Math.floor((now - session.startedAtMs) / 1000) : 0;
    const view = session
      ? {
          ...session,
          elapsedSeconds: session.status === "running" ? elapsed : session.elapsedSeconds,
          remainingSeconds:
            session.plannedDurationS === null
              ? null
              : Math.max(0, session.plannedDurationS - elapsed),
          progress:
            session.plannedDurationS === null ? 0 : Math.min(1, elapsed / session.plannedDurationS),
        }
      : null;
    return {
      nowMs: now,
      settings,
      focus: {
        state: view ? (view.status === "paused" ? "paused" : "on_track") : "idle",
        confidence: "unknown",
        reason: view
          ? "Session running. Inactivity is not treated as distraction."
          : "No session running.",
        offersCorrection: false,
      },
      session: view,
      nextTask: tasks.find((task) => task.status === "open") ?? null,
      tasks: tasks.filter((task) => task.status === "open"),
      plant,
      today,
      week: {
        focusedSeconds: 0,
        sessionsCompleted: 0,
        intentionsCompleted: 0,
        activeDays: 0,
        daysInPeriod: 7,
        averageActiveDaySeconds: 0,
      },
      contribution: contributionWindow(182),
      layout,
      reminders: [],
      history: [],
      ai: {
        configured: false,
        provider: "none",
        model: null,
        disclosure:
          "No AI provider is connected. Tasks, timers, reminders, stats and the garden all work offline.",
      },
      activity: emptyActivity,
      pointsToday: 0,
      native: false,
      revisionMs: now,
    };
  }

  function startSession(minutes: number | null): SessionView {
    const now = Date.now();
    return {
      id: "preview-session",
      mode: minutes === null ? "stopwatch" : "countdown",
      status: "running",
      intention: tasks.find((task) => task.status === "open")?.title ?? null,
      taskId: null,
      startedAtMs: now,
      plannedDurationS: minutes === null ? null : minutes * 60,
      elapsedSeconds: 0,
      remainingSeconds: minutes === null ? null : minutes * 60,
      progress: 0,
      overdue: false,
      creditSeconds: 0,
    };
  }

  return {
    async handle<T>(command: string, args: Record<string, unknown>): Promise<T> {
      switch (command) {
        case "bootstrap":
          return snapshot() as T;
        case "task_create": {
          const task: Task = {
            id: `preview-${Math.random().toString(36).slice(2, 8)}`,
            title: String(args.title ?? "").trim(),
            notes: null,
            status: "open",
            priority: 0,
            estimateMinutes: (args.estimateMinutes as number | null) ?? null,
            dueAtMs: null,
            createdAtMs: Date.now(),
            updatedAtMs: Date.now(),
            completedAtMs: null,
            sortOrder: tasks.length,
          };
          tasks = [...tasks, task];
          return task as T;
        }
        case "task_set_status": {
          const status = args.status as Task["status"];
          tasks = tasks.map((task) =>
            task.id === args.id
              ? { ...task, status, completedAtMs: status === "done" ? Date.now() : null }
              : task,
          );
          return {} as T;
        }
        case "task_rename":
          tasks = tasks.map((task) =>
            task.id === args.id ? { ...task, title: String(args.title ?? "") } : task,
          );
          return tasks.find((task) => task.id === args.id) as T;
        case "task_delete":
          tasks = tasks.filter((task) => task.id !== args.id);
          return undefined as T;
        case "session_start":
          session = startSession((args.minutes as number | null) ?? 25);
          return session as T;
        case "session_pause":
          if (session) session = { ...session, status: "paused" };
          return session as T;
        case "session_resume":
          if (session) session = { ...session, status: "running" };
          return session as T;
        case "session_finish":
        case "session_abandon":
          session = null;
          return {
            session: { id: "preview-session" },
            creditedSeconds: 0,
            pointsAwarded: 0,
            pointsCapped: false,
            recovered: false,
          } as T;
        case "settings_set": {
          // The native command serialises values; the preview has to coerce them
          // back so toggles and numbers behave the same way.
          const key = String(args.key ?? "");
          const value = String(args.value ?? "");
          if (key === "observation_enabled") {
            settings = { ...settings, observationEnabled: value === "true" };
          } else if (key === "notifications_enabled") {
            settings = { ...settings, notificationsEnabled: value === "true" };
          } else if (key === "foreground_titles") {
            settings = { ...settings, foregroundTitles: value === "true" };
          } else if (key === "excluded_apps") {
            settings = { ...settings, excludedApps: value };
          } else if (key === "daily_target_minutes") {
            settings = { ...settings, dailyTargetMinutes: Number(value) };
          } else if (key === "reduced_motion") {
            settings = { ...settings, reducedMotion: value as Settings["reducedMotion"] };
          } else if (key === "sleep_behavior") {
            settings = { ...settings, sleepBehavior: value as Settings["sleepBehavior"] };
          }
          return settings as T;
        }
        case "edge_configure":
          settings = { ...settings, edgeEnabled: Boolean(args.enabled) };
          return settings as T;
        case "layout_save":
          layout = args.items as WidgetLayout[];
          return layout as T;
        case "ai_ask": {
          const text = String(args.text ?? "");
          const match = text.match(/(\d{1,3})/);
          if (match) {
            return {
              kind: "proposal",
              message: `Start a ${match[1]}-minute focus session?`,
              proposal: {
                name: "start_focus_session",
                arguments: { mode: "countdown", minutes: Number(match[1]) },
                confirmed: false,
              },
            } satisfies AskReply as T;
          }
          return {
            kind: "unavailable",
            message:
              "No AI provider is connected. Tasks, timers, reminders, stats and the garden all work offline.",
            proposal: null,
          } satisfies AskReply as T;
        }
        case "ai_tool_execute": {
          const payload = args.call as ToolCall;
          return {
            tool: payload.name,
            summary: "Preview mode: the action was not saved.",
            data: null,
          } satisfies ToolResult as T;
        }
        case "data_export":
          return JSON.stringify({ preview: true, settings, tasks }, null, 2) as T;
        default:
          return undefined as T;
      }
    },
  };
}
