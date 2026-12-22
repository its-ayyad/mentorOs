import type { TableName, Tables } from "./types";

export type Scalar = string | number | boolean | null;

export interface Query {
  eq?: Record<string, Scalar>;
  neq?: Record<string, Scalar>;
  in?: Record<string, Scalar[]>;
  gte?: Record<string, string | number>;
  lte?: Record<string, string | number>;
  lt?: Record<string, string | number>;
  order?: { column: string; ascending?: boolean }[];
  limit?: number;
}

export type Row<T extends TableName> = Tables[T];
export type NewRow<T extends TableName> = Partial<Omit<Tables[T], "user_id">>;

/**
 * User-scoped data access. Every implementation is bound to one user and
 * filters every read and write by that user's id. With Supabase, RLS enforces
 * the same rule again inside Postgres.
 */
export interface Repo {
  readonly userId: string;
  readonly kind: "supabase" | "local";
  list<T extends TableName>(table: T, q?: Query): Promise<Row<T>[]>;
  get<T extends TableName>(table: T, id: string): Promise<Row<T> | null>;
  insert<T extends TableName>(table: T, row: NewRow<T>): Promise<Row<T>>;
  insertMany<T extends TableName>(table: T, rows: NewRow<T>[]): Promise<Row<T>[]>;
  update<T extends TableName>(table: T, id: string, patch: NewRow<T>): Promise<Row<T>>;
  upsert<T extends TableName>(table: T, row: NewRow<T>, onConflict: string[]): Promise<Row<T>>;
  remove<T extends TableName>(table: T, id: string): Promise<void>;
  removeWhere<T extends TableName>(table: T, eq: Record<string, Scalar>): Promise<void>;
}

export class NotFoundError extends Error {
  constructor(table: string) {
    super(`Not found in ${table}`);
  }
}

/** Applies a Query to in-memory rows. Shared by the local store and tests. */
export function applyQuery<R extends Record<string, unknown>>(rows: R[], q: Query = {}): R[] {
  let out = rows.filter((r) => {
    for (const [k, v] of Object.entries(q.eq ?? {})) if ((r[k] ?? null) !== v) return false;
    for (const [k, v] of Object.entries(q.neq ?? {})) if ((r[k] ?? null) === v) return false;
    for (const [k, vs] of Object.entries(q.in ?? {})) if (!vs.includes((r[k] ?? null) as Scalar)) return false;
    for (const [k, v] of Object.entries(q.gte ?? {})) if (r[k] == null || (r[k] as string | number) < v) return false;
    for (const [k, v] of Object.entries(q.lte ?? {})) if (r[k] == null || (r[k] as string | number) > v) return false;
    for (const [k, v] of Object.entries(q.lt ?? {})) if (r[k] == null || (r[k] as string | number) >= v) return false;
    return true;
  });
  if (q.order?.length) {
    out = [...out].sort((a, b) => {
      for (const { column, ascending = true } of q.order!) {
        const av = a[column] as string | number | null;
        const bv = b[column] as string | number | null;
        if (av === bv) continue;
        if (av == null) return 1; // nulls last
        if (bv == null) return -1;
        const cmp = av < bv ? -1 : 1;
        return ascending ? cmp : -cmp;
      }
      return 0;
    });
  }
  if (q.limit != null) out = out.slice(0, q.limit);
  return out;
}
