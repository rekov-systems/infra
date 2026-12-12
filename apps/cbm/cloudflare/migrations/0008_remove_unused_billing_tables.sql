-- Remove the retired, unused billing schema after adopting the provider-neutral tables.
DROP TABLE IF EXISTS cbm_checkout_orders;
DROP TABLE IF EXISTS cbm_subscriptions;
DROP TABLE IF EXISTS cbm_creem_events;
