export interface OrdersDatabase {
  orders: { id: string; original_amount_cents: number; discount_pct: number; amount_cents: number; note: string };
}
