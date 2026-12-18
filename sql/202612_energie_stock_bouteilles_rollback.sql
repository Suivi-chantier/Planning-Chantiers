-- Retour arrière de supabase/migrations/20261218004400_energie_stock_bouteilles.sql
-- (Pôle Énergie, tâche 3.4). Retire les deux tables du stock de bouteilles
-- (avec leurs règles d'accès, index et déclencheurs). Aucune autre table
-- n'est touchée. ATTENTION : supprime les bouteilles et mouvements saisis ;
-- les sauvegarder avant si les tables contiennent des données réelles.
drop table if exists public.energie_bouteilles_mouvements;
drop table if exists public.energie_bouteilles;
