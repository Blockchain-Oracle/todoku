-- Order state guard: the database refuses any status change the state machine does not allow.
-- Mirrors TRANSITIONS in src/server/orders/machine.ts (a vitest test fails if the two drift apart).
-- Also freezes a delivery's request id once it has been dispatched to the provider.

CREATE OR REPLACE FUNCTION todoku_order_transition_allowed(from_status text, to_status text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT (from_status, to_status) IN (
    -- todoku:transitions:start
    ('quoted', 'awaiting_payment'),
    ('quoted', 'held'),
    ('quoted', 'expired'),
    ('awaiting_payment', 'held'),
    ('awaiting_payment', 'expired'),
    ('expired', 'held'),
    ('held', 'delivering'),
    ('held', 'reclaimed'),
    ('held', 'failed'),
    ('delivering', 'delivered'),
    ('delivering', 'failed'),
    ('delivering', 'needs_review'),
    ('delivering', 'reclaimed'),
    ('needs_review', 'delivering'),
    ('needs_review', 'delivered'),
    ('needs_review', 'failed'),
    ('needs_review', 'reclaimed'),
    ('delivered', 'released'),
    ('delivered', 'failed'),
    ('failed', 'refunded'),
    ('failed', 'delivered'),
    ('failed', 'reclaimed'),
    ('released', 'reversed'),
    ('reversed', 'refunded'),
    ('refunded', 'delivered_after_refund'),
    ('reclaimed', 'delivered_after_refund')
    -- todoku:transitions:end
  );
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION todoku_orders_status_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'quoted' THEN
      RAISE EXCEPTION 'orders: new orders must start as quoted, got %', NEW.status;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT todoku_order_transition_allowed(OLD.status, NEW.status) THEN
      RAISE EXCEPTION 'orders: illegal transition % -> % for order %', OLD.status, NEW.status, OLD.id;
    END IF;
  END IF;

  IF NEW.chain_order_id IS DISTINCT FROM OLD.chain_order_id
     OR NEW.escrow_address IS DISTINCT FROM OLD.escrow_address
     OR NEW.payer IS DISTINCT FROM OLD.payer
     OR NEW.amount_qusdc IS DISTINCT FROM OLD.amount_qusdc THEN
    RAISE EXCEPTION 'orders: chain identity and amount are immutable (order %)', OLD.id;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
--> statement-breakpoint

CREATE TRIGGER orders_status_guard
BEFORE INSERT OR UPDATE ON orders
FOR EACH ROW EXECUTE FUNCTION todoku_orders_status_guard();
--> statement-breakpoint

CREATE OR REPLACE FUNCTION todoku_deliveries_request_id_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.dispatched_at IS NOT NULL AND NEW.request_id IS DISTINCT FROM OLD.request_id THEN
    RAISE EXCEPTION 'deliveries: request id is frozen after dispatch (delivery %)', OLD.id;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
--> statement-breakpoint

CREATE TRIGGER deliveries_request_id_guard
BEFORE UPDATE ON deliveries
FOR EACH ROW EXECUTE FUNCTION todoku_deliveries_request_id_guard();
