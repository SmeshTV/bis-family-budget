import { can, type PermissionKey, type Session, type User } from "./types";

export function canActInFamily(session: Session | null, familyId: string, permission: PermissionKey): boolean {
  return !!session && session.familyId === familyId && can(session.role, permission);
}

export function countFamilyOwners(users: Pick<User, "familyId" | "role">[], familyId: string): number {
  return users.filter((user) => user.familyId === familyId && user.role === "owner").length;
}
