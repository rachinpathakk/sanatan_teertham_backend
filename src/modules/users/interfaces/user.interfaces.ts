export interface CreateUserData {
  email: string;
  passwordHash: string;
  firstName: string;
  lastName?: string | null;
}

export interface FindUsersPageOptions {
  offset: number;
  limit: number;
  sortOrder: 'ASC' | 'DESC';
  /** Only users holding this role code. */
  roleCode?: string;
  isActive?: boolean;
  /** Case-insensitive match on email, first or last name. */
  search?: string;
}
