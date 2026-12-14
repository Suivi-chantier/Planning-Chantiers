-- Retour arrière de supabase/migrations/20261214200000_portail_client_invest_actualites.sql (tâche 17).
-- Retire la seule fonction créée. Aucune donnée à sauvegarder : la migration n'écrit rien.
-- L'interrupteur planning_config « portail_actualites_clients » n'est pas touché (décision de Matthieu).
drop function if exists public.portail_actualites(boolean);
