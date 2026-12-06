import { describe, expect, it } from "vitest";

import { focusLabel, focusTone } from "./focus";
import { formatClock, formatMinutes } from "./time";

describe("formatClock", () => {
  it("formats minutes and seconds with tabular padding", () => {
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(65)).toBe("01:05");
    expect(formatClock(1500)).toBe("25:00");
  });

  it("adds hours only when needed", () => {
    expect(formatClock(3600)).toBe("1:00:00");
    expect(formatClock(3725)).toBe("1:02:05");
  });

  it("never renders negative time", () => {
    expect(formatClock(-30)).toBe("00:00");
  });
});

describe("formatMinutes", () => {
  it("summarises durations without implying precision", () => {
    expect(formatMinutes(0)).toBe("0m");
    expect(formatMinutes(90)).toBe("2m");
    expect(formatMinutes(3900)).toBe("1h 5m");
    expect(formatMinutes(7200)).toBe("2h");
  });
});

describe("focus tone", () => {
  it("reserves red for sustained possible drift only", () => {
    expect(focusTone("on_track")).toBe("accent");
    expect(focusTone("possible_drift")).toBe("amber");
    expect(focusTone("sustained_possible_drift")).toBe("red");
    expect(focusTone("idle")).toBe("neutral");
  });

  it("labels states without judging the user", () => {
    expect(focusLabel("possible_drift")).toBe("Maybe elsewhere");
    expect(focusLabel("sustained_possible_drift")).toBe("Awhile elsewhere");
  });
});
