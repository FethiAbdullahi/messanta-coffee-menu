-- Signature drinks: feature any product on the home "Signature Drinks" section
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS is_signature BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS signature_order INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_products_is_signature
  ON public.products (is_signature, signature_order)
  WHERE is_signature = true;

-- Seed a few known drinks as signature (safe if names missing)
UPDATE public.products
SET is_signature = true,
    signature_order = CASE lower(name)
      WHEN 'caramel iced latte' THEN 1
      WHEN 'chocolate iced latte' THEN 2
      WHEN 'hot caramel' THEN 3
      ELSE 10
    END
WHERE lower(name) IN (
  'caramel iced latte',
  'chocolate iced latte',
  'hot caramel'
);
