import * as bcrypt from 'bcrypt';

const STAFF_PASSWORD_ROUNDS = 12;

export async function hashStaffPassword(password: string): Promise<string> {
  return bcrypt.hash(password, STAFF_PASSWORD_ROUNDS);
}