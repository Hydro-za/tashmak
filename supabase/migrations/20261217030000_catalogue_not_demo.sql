-- The seeded catalogue is the business's base catalogue: drop the "demo" label and placeholder text.
-- Only flags and placeholder text change; names, prices, links and stock quantities are untouched.
update public.products           set data = jsonb_set(data, '{demo}', 'false') where data->>'demo' = 'true';
update public.materials          set data = jsonb_set(data, '{demo}', 'false') where data->>'demo' = 'true';
update public.machines           set data = jsonb_set(data, '{demo}', 'false') where data->>'demo' = 'true';
update public.labour_types       set data = jsonb_set(data, '{demo}', 'false') where data->>'demo' = 'true';
update public.finishing_options  set data = jsonb_set(data, '{demo}', 'false') where data->>'demo' = 'true';
update public.product_categories set data = jsonb_set(data, '{demo}', 'false') where data->>'demo' = 'true';
update public.pricing_settings   set data = jsonb_set(data, '{demo}', 'false') where data->>'demo' = 'true';
update public.materials   set data = jsonb_set(data, '{supplier}', '""') where data->>'supplier' = 'Demo Supplier';
update public.stock_items set notes = null where notes like 'DEMO TEST STOCK%';
update public.stock_items set supplier = null where supplier = 'Demo Supplier';
