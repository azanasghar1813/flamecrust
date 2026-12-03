import crypto from 'crypto';
import { dbEngine } from '../database/sqlite.js';
import { SYSTEM_SHIFT_ID } from '../sync/syncIdentities.js';

export const cashierSessionRepository = {
  findOpenSessionForUser: (userId) => {
    return dbEngine.prepare(`
      SELECT * FROM cashier_sessions
      WHERE user_id = ? AND status = 'OPEN'
      ORDER BY opened_at DESC
      LIMIT 1
    `).get(userId);
  },

  findOpenBranchSession: () => {
    return dbEngine.prepare(`
      SELECT * FROM cashier_sessions
      WHERE status = 'OPEN'
      ORDER BY opened_at DESC
      LIMIT 1
    `).get();
  },

  updateOpeningFloat: (sessionId, openingFloat) => {
    return dbEngine.prepare(`
      UPDATE cashier_sessions
      SET opening_float = ?
      WHERE id = ? AND status = 'OPEN'
    `).run(Number(openingFloat) || 0, sessionId);
  },

  createSession: (userId, terminalId = 'DEFAULT_TERMINAL', openingFloat = 0) => {
    const id = crypto.randomUUID();
    dbEngine.prepare(`
      INSERT INTO cashier_sessions (id, user_id, terminal_id, opening_float, status)
      VALUES (?, ?, ?, ?, 'OPEN')
    `).run(id, userId, terminalId, openingFloat);
    return id;
  },

  getOrCreateOpenSession: (userId, terminalId = 'DEFAULT_TERMINAL', openingFloat = 0) => {
    const existing = cashierSessionRepository.findOpenSessionForUser(userId);
    if (existing) return existing.id;
    return cashierSessionRepository.createSession(userId, terminalId, openingFloat);
  },

  findById: (sessionId) => {
    return dbEngine.prepare('SELECT * FROM cashier_sessions WHERE id = ?').get(sessionId);
  },

  ensureSystemFallbackShift: (userId) => {
    const existing = dbEngine.prepare('SELECT id FROM cashier_sessions WHERE id = ?').get(SYSTEM_SHIFT_ID);
    if (existing) return SYSTEM_SHIFT_ID;
    const ownerId = userId || dbEngine.prepare('SELECT id FROM users ORDER BY created_at ASC LIMIT 1').get()?.id;
    dbEngine.prepare(`
      INSERT OR IGNORE INTO cashier_sessions (id, user_id, terminal_id, opening_float, status)
      VALUES (?, ?, 'NO_SHIFT_MODE', 0, 'CLOSED')
    `).run(SYSTEM_SHIFT_ID, ownerId);
    return SYSTEM_SHIFT_ID;
  },

  resolveOperationalShiftId: (providedSessionId, userId) => {
    if (providedSessionId) {
      const provided = dbEngine.prepare('SELECT id, status FROM cashier_sessions WHERE id = ?').get(providedSessionId);
      if (provided && provided.status === 'OPEN') {
        return provided.id;
      }
    }
    const openBranch = cashierSessionRepository.findOpenBranchSession()
      || (userId ? cashierSessionRepository.findOpenSessionForUser(userId) : null);
    if (openBranch?.id) return openBranch.id;
    return cashierSessionRepository.ensureSystemFallbackShift(userId);
  },
};
