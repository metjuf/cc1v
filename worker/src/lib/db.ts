export async function isMember(db: D1Database, projectId: string, userId: string): Promise<boolean> {
  const result = await db
    .prepare('SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ?')
    .bind(projectId, userId)
    .first()
  return result !== null
}

export async function isOwner(db: D1Database, projectId: string, userId: string): Promise<boolean> {
  const result = await db
    .prepare("SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ? AND role = 'owner'")
    .bind(projectId, userId)
    .first()
  return result !== null
}

export function generateId(): string {
  return crypto.randomUUID()
}
