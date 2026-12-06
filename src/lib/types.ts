export type SessionMode = "countdown" | "pomodoro" | "stopwatch";
export type SessionStatus = "running" | "paused" | "completed" | "abandoned";

export type FocusState =
  | "idle"
  | "session_starting"
  | "on_track"
  | "possible_drift"
  | "sustained_possible_drift"
  | "intentional_break"
  | "paused"
  | "completed"
  | "disabled";

export type Confidence = "unknown" | "low" | "medium" | "high";

export interface Classification {
  state: FocusState;
  confidence: Confidence;
  reason: string;
  offersCorrection: boolean;
}

export interface Task {
  id: string;
  title: string;
  notes: string | null;
  status: "open" | "done" | "archived";
  priority: number;
  estimateMinutes: number | null;
  dueAtMs: number | null;
  createdAtMs: number;
  updatedAtMs: number;
  completedAtMs: number | null;
  sortOrder: number;
}

export interface SessionView {
  id: string;
  mode: SessionMode;
  status: SessionStatus;
  intention: string | null;
  taskId: string | null;
  startedAtMs: number;
  plannedDurationS: number | null;
  elapsedSeconds: number;
  remainingSeconds: number | null;
  progress: number;
  overdue: boolean;
  creditSeconds: number;
}

export interface PlantView {
  species: string;
  growthPoints: number;
  vitality: number;
  stage: "seed" | "sprout" | "sapling" | "leafy" | "bloom";
  stageIndex: number;
  nextStageAt: number | null;
  stageProgress: number;
  dormant: boolean;
  strictMode: boolean;
  dailyPointCap: number;
}

export interface DailyStat {
  dateKey: string;
  focusedSeconds: number;
  sessionsCompleted: number;
  intentionsCompleted: number;
  pointsEarned: number;
  targetSeconds: number;
}

export interface ContributionDay {
  dateKey: string;
  focusedSeconds: number;
  level: 0 | 1 | 2 | 3 | 4;
  targetSeconds: number;
}

export interface PeriodTotals {
  focusedSeconds: number;
  sessionsCompleted: number;
  intentionsCompleted: number;
  activeDays: number;
  daysInPeriod: number;
  averageActiveDaySeconds: number;
}

export interface WidgetLayout {
  widgetId: string;
  position: number;
  isVisible: boolean;
}

export interface Reminder {
  id: string;
  title: string;
  scheduledAtMs: number;
  status: string;
  deliveredAtMs: number | null;
  createdAtMs: number;
}

export interface Settings {
  edgeEnabled: boolean;
  edgeActivationPx: number;
  edgePosition: "left" | "right";
  dailyTargetMinutes: number;
  reducedMotion: "system" | "reduced" | "full";
  observationEnabled: boolean;
  excludedApps: string;
  foregroundTitles: boolean;
  notificationsEnabled: boolean;
  sleepBehavior: "wall_clock" | "pause_on_sleep" | "ask";
}

export interface ActivitySnapshot {
  foregroundApp: string | null;
  excludedAppSeconds: number;
  idleSeconds: number;
  sampledAtMs: number;
}

export interface AiStatus {
  configured: boolean;
  provider: string;
  model: string | null;
  disclosure: string;
}

export interface Snapshot {
  nowMs: number;
  settings: Settings;
  focus: Classification;
  session: SessionView | null;
  nextTask: Task | null;
  tasks: Task[];
  plant: PlantView;
  today: DailyStat;
  week: PeriodTotals;
  contribution: ContributionDay[];
  layout: WidgetLayout[];
  reminders: Reminder[];
  history: Array<{
    id: string;
    intention: string | null;
    startedAtMs: number;
    elapsedS: number | null;
    creditedS: number | null;
    status: SessionStatus;
    mode: SessionMode;
  }>;
  ai: AiStatus;
  activity: ActivitySnapshot;
  pointsToday: number;
  native: boolean;
  revisionMs: number;
}

export interface ToolCall {
  name: string;
  arguments: Record<string, unknown>;
  confirmed: boolean;
}

export interface ToolResult {
  tool: string;
  summary: string;
  data: unknown;
}

export interface AskReply {
  kind: "proposal" | "unavailable";
  message: string;
  proposal: ToolCall | null;
}

export interface FinishOutcome {
  session: { id: string };
  creditedSeconds: number;
  pointsAwarded: number;
  pointsCapped: boolean;
  recovered: boolean;
}
