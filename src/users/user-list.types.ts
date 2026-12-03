import { StaffProfileRow } from './user-profile.select';

export type UserListResponse = {
  data: StaffProfileRow[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
};