-- Retour arrière de supabase/migrations/20261217180000_energie_parc_equipements.sql
-- (Pôle Énergie, tâche 1.1). Supprime la seule table créée (index, déclencheur,
-- droits et règles d'accès partent avec elle).
drop table if exists public.energie_equipements;
