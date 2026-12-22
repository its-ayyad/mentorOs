// Integration architecture for calendar/email providers.
//
// Today MentorOS gets calendar data in three honest ways:
//   1. "manual"            – classes/appointments typed into the planner
//   2. "ics"               – an .ics file export (Google Calendar, university timetable)
//   3. "claude_connector"  – Claude reads Google Calendar with its own official
//                            connector and mirrors events through the MCP tool
//                            `import_calendar_events`
//
// A direct Google API adapter can be added later behind the same interface.
// It is intentionally NOT implemented: it needs your own Google Cloud OAuth
// client (see README → "Direct Google APIs (future)"), and MentorOS never
// pretends a connection exists.

import type { CalendarEvent } from "../data/types";

export type CalendarSource = CalendarEvent["source"];

export interface ExternalEvent {
  externalId: string;
  title: string;
  start: Date;
  end: Date;
  location?: string | null;
}

/** Read-only calendar provider. Write operations are deliberately absent. */
export interface CalendarProvider {
  readonly source: CalendarSource;
  readonly status: "available" | "not_configured" | "not_implemented";
  listEvents(from: Date, to: Date): Promise<ExternalEvent[]>;
}

/** Actions with side effects outside MentorOS always require explicit approval. */
export interface ConsequentialAction {
  kind: "send_email" | "create_event" | "update_event" | "delete_event";
  summary: string;
  requiresApproval: true;
}

export function googleApiStatus(): CalendarProvider["status"] {
  return "not_implemented";
}

export const googleCalendarProvider: CalendarProvider = {
  source: "google_api",
  status: googleApiStatus(),
  async listEvents() {
    throw new Error(
      "Direct Google Calendar access is not implemented. Use Claude's Google connector with the MentorOS MCP tool import_calendar_events, or import an .ics file.",
    );
  },
};
