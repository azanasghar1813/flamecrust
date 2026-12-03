import crypto from 'crypto';

/**
 * Seeds Default Categories (Fast Food, Deals, Drinks) as ACTIVE.
 * Uses name check to guarantee idempotency.
 *
 * @param {Object} db
 * @returns {Object}
 */
export const runCatalogSeeder = (db) => {
  let inserted = 0;

  const checkCategory = db.prepare('SELECT id FROM categories WHERE name = ?');
  const insertCategory = db.prepare(
    "INSERT INTO categories (id, name, display_order, color_code, lifecycle_state, visibility) VALUES (?, ?, ?, ?, 'ACTIVE', 'VISIBLE')"
  );

  const defaultCategories = [
    { name: 'Fast Food', order: 10, color: '#F59E0B' },
    { name: 'Deals', order: 20, color: '#10B981' },
    { name: 'Drinks', order: 30, color: '#3B82F6' }
  ];

  for (const cat of defaultCategories) {
    const exists = checkCategory.get(cat.name);
    if (!exists) {
      const res = insertCategory.run(crypto.randomUUID(), cat.name, cat.order, cat.color);
      if (res.changes > 0) inserted++;
    }
  }

  return { name: 'Catalog', inserted };
};
