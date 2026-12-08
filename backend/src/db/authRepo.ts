export const DEFAULT_OWNER_ID = 'owner';

export type UserRole = 'admin' | 'user';

export interface UserRecord {
  id: string;
  email: string;
  role: UserRole;
  active: number;
  display_name: string | null;
  created_at: string;
  last_login_at: string | null;
  dive_count?: number;
}

export interface WebAuthnCredentialRecord {
  id: string;
  user_id: string;
  public_key: string;
  counter: number;
  transports_json: string;
  created_at: string;
}

export interface AuthRepository {
  listUsers(): Promise<UserRecord[]>;
  getUserById(id: string): Promise<UserRecord | null>;
  getUserByEmail(email: string): Promise<UserRecord | null>;
  ensureOwnerUser(ownerEmail: string): Promise<UserRecord>;
  createUser(params: {
    email: string;
    display_name?: string | null;
    role?: UserRole;
  }): Promise<UserRecord>;
  updateUser(
    id: string,
    patch: { active?: number; display_name?: string | null; role?: UserRole },
  ): Promise<UserRecord | null>;
  touchLastLogin(id: string, displayNameIfEmpty?: string | null): Promise<void>;
  deleteUser(id: string): Promise<boolean>;

  listCredentials(userId?: string): Promise<WebAuthnCredentialRecord[]>;
  getCredentialById(id: string): Promise<WebAuthnCredentialRecord | null>;
  saveCredential(
    userId: string,
    id: string,
    publicKey: string,
    transports: string[],
  ): Promise<void>;
  updateCredentialCounter(id: string, counter: number): Promise<void>;
}

export function createD1AuthRepository(db: D1Database): AuthRepository {
  return {
    async listUsers(): Promise<UserRecord[]> {
      const { results } = await db
        .prepare(
          `SELECT u.id, u.email, u.role, u.active, u.display_name, u.created_at, u.last_login_at,
                  COUNT(d.id) AS dive_count
           FROM users u
           LEFT JOIN dives d ON d.user_id = u.id
           GROUP BY u.id
           ORDER BY CASE WHEN u.id = ? THEN 0 ELSE 1 END, u.created_at ASC`,
        )
        .bind(DEFAULT_OWNER_ID)
        .all<UserRecord>();
      return results ?? [];
    },

    async getUserById(id: string): Promise<UserRecord | null> {
      const row = await db
        .prepare(
          'SELECT id, email, role, active, display_name, created_at, last_login_at FROM users WHERE id = ?',
        )
        .bind(id)
        .first<UserRecord>();
      return row ?? null;
    },

    async getUserByEmail(email: string): Promise<UserRecord | null> {
      const normalized = email.trim().toLowerCase();
      if (!normalized) return null;
      const row = await db
        .prepare(
          'SELECT id, email, role, active, display_name, created_at, last_login_at FROM users WHERE lower(email) = ?',
        )
        .bind(normalized)
        .first<UserRecord>();
      return row ?? null;
    },

    async ensureOwnerUser(ownerEmail: string): Promise<UserRecord> {
      const normalized = ownerEmail.trim().toLowerCase();
      await db
        .prepare(
          `INSERT INTO users (id, email, role, active)
           VALUES (?, ?, 'admin', 1)
           ON CONFLICT(id) DO UPDATE SET
             email = excluded.email,
             role = 'admin',
             active = 1`,
        )
        .bind(DEFAULT_OWNER_ID, normalized)
        .run();
      const row = await this.getUserById(DEFAULT_OWNER_ID);
      if (!row) {
        throw new Error('Failed to initialize owner user');
      }
      return row;
    },

    async createUser(params: {
      email: string;
      display_name?: string | null;
      role?: UserRole;
    }): Promise<UserRecord> {
      const normalized = params.email.trim().toLowerCase();
      const existing = await this.getUserByEmail(normalized);
      if (existing) {
        if (existing.active !== 1 || (params.display_name && !existing.display_name)) {
          const updated = await this.updateUser(existing.id, {
            active: 1,
            display_name: params.display_name ?? existing.display_name,
          });
          if (updated) return updated;
        }
        return existing;
      }
      const id = crypto.randomUUID();
      const role: UserRole = params.role === 'admin' ? 'admin' : 'user';
      await db
        .prepare(
          `INSERT INTO users (id, email, role, active, display_name)
           VALUES (?, ?, ?, 1, ?)`,
        )
        .bind(id, normalized, role, params.display_name?.trim() || null)
        .run();
      const created = await this.getUserById(id);
      if (!created) throw new Error('Failed to create user');
      return created;
    },

    async updateUser(
      id: string,
      patch: { active?: number; display_name?: string | null; role?: UserRole },
    ): Promise<UserRecord | null> {
      const existing = await this.getUserById(id);
      if (!existing) return null;

      // Owner cannot be deactivated or demoted
      const nextActive =
        id === DEFAULT_OWNER_ID ? 1 : patch.active !== undefined ? (patch.active ? 1 : 0) : existing.active;
      const nextRole: UserRole =
        id === DEFAULT_OWNER_ID
          ? 'admin'
          : patch.role === 'admin' || patch.role === 'user'
            ? patch.role
            : existing.role;
      const nextDisplayName =
        patch.display_name !== undefined
          ? patch.display_name?.trim() || null
          : existing.display_name;

      await db
        .prepare('UPDATE users SET active = ?, role = ?, display_name = ? WHERE id = ?')
        .bind(nextActive, nextRole, nextDisplayName, id)
        .run();
      return this.getUserById(id);
    },

    async touchLastLogin(id: string, displayNameIfEmpty?: string | null): Promise<void> {
      if (displayNameIfEmpty && displayNameIfEmpty.trim()) {
        await db
          .prepare(
            `UPDATE users
             SET last_login_at = datetime('now'),
                 display_name = COALESCE(display_name, ?)
             WHERE id = ?`,
          )
          .bind(displayNameIfEmpty.trim(), id)
          .run();
      } else {
        await db
          .prepare(`UPDATE users SET last_login_at = datetime('now') WHERE id = ?`)
          .bind(id)
          .run();
      }
    },

    async deleteUser(id: string): Promise<boolean> {
      if (id === DEFAULT_OWNER_ID) return false;
      const existing = await this.getUserById(id);
      if (!existing) return false;

      // Cascade delete all user-owned records
      await db.batch([
        db.prepare('DELETE FROM dive_species_sightings WHERE user_id = ?').bind(id),
        db.prepare('DELETE FROM dive_photos WHERE user_id = ?').bind(id),
        db.prepare('DELETE FROM dives WHERE user_id = ?').bind(id),
        db.prepare('DELETE FROM dive_sites WHERE user_id = ?').bind(id),
        db.prepare('DELETE FROM dive_centers WHERE user_id = ?').bind(id),
        db.prepare('DELETE FROM buddies WHERE user_id = ?').bind(id),
        db.prepare('DELETE FROM dive_computers WHERE user_id = ?').bind(id),
        db.prepare('DELETE FROM gear_items WHERE user_id = ?').bind(id),
        db.prepare('DELETE FROM certifications WHERE user_id = ?').bind(id),
        db.prepare('DELETE FROM user_settings WHERE user_id = ?').bind(id),
        db.prepare('DELETE FROM diver_profile WHERE user_id = ?').bind(id),
        db.prepare('DELETE FROM suunto_tokens WHERE user_id = ?').bind(id),
        db.prepare('DELETE FROM webauthn_credentials WHERE user_id = ?').bind(id),
        db.prepare('DELETE FROM users WHERE id = ?').bind(id),
      ]);
      return true;
    },

    async listCredentials(userId?: string): Promise<WebAuthnCredentialRecord[]> {
      if (userId) {
        const { results } = await db
          .prepare(
            'SELECT id, user_id, public_key, counter, transports_json, created_at FROM webauthn_credentials WHERE user_id = ? ORDER BY created_at DESC',
          )
          .bind(userId)
          .all<WebAuthnCredentialRecord>();
        return results ?? [];
      }
      const { results } = await db
        .prepare(
          `SELECT w.id, w.user_id, w.public_key, w.counter, w.transports_json, w.created_at
           FROM webauthn_credentials w
           LEFT JOIN users u ON u.id = w.user_id
           WHERE u.id IS NULL OR u.active = 1
           ORDER BY w.created_at DESC`,
        )
        .all<WebAuthnCredentialRecord>();
      return results ?? [];
    },

    async getCredentialById(id: string): Promise<WebAuthnCredentialRecord | null> {
      const row = await db
        .prepare(
          'SELECT id, user_id, public_key, counter, transports_json, created_at FROM webauthn_credentials WHERE id = ?',
        )
        .bind(id)
        .first<WebAuthnCredentialRecord>();
      return row ?? null;
    },

    async saveCredential(
      userId: string,
      id: string,
      publicKey: string,
      transports: string[],
    ): Promise<void> {
      await db
        .prepare(
          `INSERT INTO webauthn_credentials (id, user_id, public_key, counter, transports_json)
           VALUES (?, ?, ?, 0, ?)
           ON CONFLICT(id) DO UPDATE SET
             user_id = excluded.user_id,
             public_key = excluded.public_key,
             transports_json = excluded.transports_json`,
        )
        .bind(id, userId, publicKey, JSON.stringify(transports))
        .run();
    },

    async updateCredentialCounter(id: string, counter: number): Promise<void> {
      await db
        .prepare('UPDATE webauthn_credentials SET counter = ? WHERE id = ?')
        .bind(counter, id)
        .run();
    },
  };
}
