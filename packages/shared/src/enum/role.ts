export const Role = {
  READER: "READER",
  CONTRIBUTOR: "CONTRIBUTOR",
  EDITOR: "EDITOR",
  ADMIN: "ADMIN",
} as const;

export type Role = (typeof Role)[keyof typeof Role];
