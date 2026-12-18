-- ════════════════════════════════════════════════════════════
-- 017 — Default category: Perfumes (عطور)
-- Run once in the Supabase SQL Editor. Safe to run again.
--
-- Default categories are global rows (user_id IS NULL) visible to every user
-- (RLS policy "categories_read"). Do not insert per-user copies.
-- The icon is a key; the app draws 'perfume' as Lucide's SprayCan
-- (src/lib/categoryIcons.ts).
-- ════════════════════════════════════════════════════════════

INSERT INTO public.categories (user_id, name_ar, name_en, icon, is_default)
SELECT NULL, 'عطور', 'Perfumes', 'perfume', TRUE
WHERE NOT EXISTS (
  SELECT 1 FROM public.categories
   WHERE user_id IS NULL AND name_ar = 'عطور'
);

-- Check:
-- SELECT id, name_ar, name_en, icon, is_default FROM public.categories WHERE user_id IS NULL ORDER BY name_ar;
