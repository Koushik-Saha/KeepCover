// Client-safe constants for the pilot form (no locale/state imports here,
// so the browser bundle stays small).
export const ORG_TYPES = ["clinic", "food_bank", "library", "other"] as const;
export const SIZES = ["lt100", "100-499", "500-1999", "2000plus"] as const;
export const PILOT_FIELDS = ["orgName", "orgType", "city", "state", "contactName", "contactEmail", "contactPhone", "membersServed", "message"] as const;
export type PilotField = (typeof PILOT_FIELDS)[number];
export type PilotValues = Record<PilotField, string>;
