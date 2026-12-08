import { StaffProfileRow } from './user-profile.select';

/** Authenticated staff profile returned by GET /users/me. */
export type StaffSelfProfile = StaffProfileRow & {
  permissions: string[];
};