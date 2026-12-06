import type { FocusState } from "./types";

export type Tone = "neutral" | "accent" | "amber" | "red" | "break" | "muted";

export function focusTone(state: FocusState): Tone {
  switch (state) {
    case "on_track":
      return "accent";
    case "possible_drift":
      return "amber";
    case "sustained_possible_drift":
      return "red";
    case "intentional_break":
      return "break";
    case "paused":
      return "muted";
    case "disabled":
      return "muted";
    default:
      return "neutral";
  }
}

/** Human wording: a state is evidence, never a verdict about the person. */
export function focusLabel(state: FocusState): string {
  switch (state) {
    case "idle":
      return "Ready";
    case "session_starting":
      return "Starting";
    case "on_track":
      return "In session";
    case "possible_drift":
      return "Maybe elsewhere";
    case "sustained_possible_drift":
      return "Awhile elsewhere";
    case "intentional_break":
      return "On a break";
    case "paused":
      return "Paused";
    case "completed":
      return "Session finished";
    case "disabled":
      return "Observation off";
  }
}
