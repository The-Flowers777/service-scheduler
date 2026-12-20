import type { SQLiteBindValue, SQLiteDatabase } from 'expo-sqlite';
import type { Customer } from '../db/types.ts';
import { uid } from '../utils/id.ts';

export interface CustomerQuery {
  search?: string;
  sortBy?: 'name' | 'route';
}

export async function listCustomers(db: SQLiteDatabase, query: CustomerQuery = {}): Promise<Customer[]> {
  const where: string[] = [];
  const params: SQLiteBindValue[] = [];
  const search = query.search?.trim();
  if (search) {
    where.push('(name LIKE ? OR phone LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  const orderBy = query.sortBy === 'route' ? 'route_seq ASC, name ASC' : 'name ASC';
  return db.getAllAsync<Customer>(
    `SELECT * FROM customers ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ${orderBy}`,
    ...params,
  );
}

export async function getCustomer(db: SQLiteDatabase, id: string): Promise<Customer | null> {
  return db.getFirstAsync<Customer>('SELECT * FROM customers WHERE id = ?', id) ?? null;
}

export async function findCustomerByPhone(db: SQLiteDatabase, phone: string): Promise<Customer | null> {
  return db.getFirstAsync<Customer>('SELECT * FROM customers WHERE phone = ? ORDER BY updated_at DESC LIMIT 1', phone) ?? null;
}

export async function createCustomer(
  db: SQLiteDatabase,
  input: { name: string; phone?: string | null; address?: string | null; route_seq?: number; note?: string | null },
): Promise<string> {
  const id = uid();
  const ts = Date.now();
  await db.runAsync(
    'INSERT INTO customers (id, name, phone, address, route_seq, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    id,
    input.name,
    input.phone ?? null,
    input.address ?? null,
    input.route_seq ?? 0,
    input.note ?? null,
    ts,
    ts,
  );
  return id;
}

export async function updateCustomer(
  db: SQLiteDatabase,
  id: string,
  patch: Partial<Pick<Customer, 'name' | 'phone' | 'address' | 'route_seq' | 'note'>>,
): Promise<void> {
  const current = await getCustomer(db, id);
  if (!current) throw new Error('客户不存在');
  await db.runAsync(
    'UPDATE customers SET name=?, phone=?, address=?, route_seq=?, note=?, updated_at=? WHERE id=?',
    patch.name ?? current.name,
    patch.phone ?? current.phone,
    patch.address ?? current.address,
    patch.route_seq ?? current.route_seq,
    patch.note ?? current.note,
    Date.now(),
    id,
  );
}

export async function deleteCustomer(db: SQLiteDatabase, id: string): Promise<void> {
  const related = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM appointments WHERE customer_id = ?', id);
  if ((related?.n ?? 0) > 0) throw new Error('该客户存在关联预约，不能直接删除');
  await db.runAsync('DELETE FROM customers WHERE id = ?', id);
}
