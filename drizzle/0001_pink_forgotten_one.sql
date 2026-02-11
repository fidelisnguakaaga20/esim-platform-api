ALTER TABLE "orders" DROP CONSTRAINT "orders_idempotency_key_unique";--> statement-breakpoint
ALTER TABLE "esims" ADD CONSTRAINT "esims_order_id_unique" UNIQUE("order_id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_user_id_idempotency_key_unique" UNIQUE("user_id","idempotency_key");