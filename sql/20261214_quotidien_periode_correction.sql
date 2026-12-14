-- 20261214_quotidien_periode_correction — Quotidien immobilier : corrige la période (« week_end » / « jour ») des
-- éléments déjà collectés. Fichier identique : sql/20261214_quotidien_periode_correction.sql et
-- supabase/migrations/20261214160000_quotidien_periode_correction.sql.
--
-- Constat (page « Actualités immobilières », 14/12/2026) : 60 éléments sur 72 marqués « week_end », y compris des textes
-- publiés du mardi 08 au vendredi 11/12 : le premier passage (un lundi) classait « week_end » tout ce qui était publié
-- avant lui. Règle corrigée (module pur quotidienCollecte.mjs, periodeElement) : « week_end » SEULEMENT si la date de
-- publication tombe un samedi ou un dimanche (jour de Paris : la colonne date_publication est déjà ce jour) ; un
-- élément sans date n'est jamais « week_end ».
--
-- Ce que fait le script : les éléments « week_end » dont la date de publication n'est ni un samedi ni un dimanche (ou
-- est absente) passent à « jour ». Aucune ligne supprimée, aucune autre colonne touchée.
--
-- Garde-fous :
--   (1) nombre de lignes à corriger compté en lecture seule sur la base le 14/12/2026 : 53 ; si le script en trouve
--       un autre nombre que 53 (premier passage) ou 0 (déjà fait), il s'arrête sans rien changer ;
--   (2) chaque ligne est copiée (identifiant, période d'avant) dans la sauvegarde datée AVANT d'être modifiée, et seule
--       une ligne présente dans la sauvegarde est modifiée ;
--   (3) contrôle, copie et modification sont dans UN SEUL bloc : tout ou rien, même exécuté hors transaction.
-- Rejouable : un second passage ne trouve plus rien (0) et ne change rien.
--
-- Retour arrière :
--   update public.invest_quotidien_elements e set periode = s.periode_avant
--     from public.sauvegarde_20261214_quotidien_periode s where s.id = e.id;

-- 1. Sauvegarde datée : réservée aux collaborateurs (deny by default), aucun droit pour anon ni authenticated.
create table if not exists public.sauvegarde_20261214_quotidien_periode (
  id             uuid primary key,
  periode_avant  text not null,
  sauvegarde_le  timestamptz not null default now()
);
alter table public.sauvegarde_20261214_quotidien_periode enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'sauvegarde_20261214_quotidien_periode'
                 and policyname = 'profero_collaborateurs_seulement') then
    create policy profero_collaborateurs_seulement on public.sauvegarde_20261214_quotidien_periode
      as restrictive for all to authenticated
      using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
  end if;
end $$;
revoke all on public.sauvegarde_20261214_quotidien_periode from public, anon, authenticated;
comment on table public.sauvegarde_20261214_quotidien_periode is
  'Sauvegarde du 14/12/2026 : période d''avant des éléments du quotidien repassés de « week_end » à « jour » (20261214160000_quotidien_periode_correction).';

-- 2. Garde-fou, copie dans la sauvegarde, PUIS correction des seules lignes sauvegardées (un seul bloc).
do $$
declare n integer;
begin
  select count(*) into n from public.invest_quotidien_elements e
   where e.periode = 'week_end' and (e.date_publication is null or extract(isodow from e.date_publication) not in (6, 7));
  if n not in (0, 53) then
    raise exception 'Correction de la période arrêtée : % ligne(s) trouvée(s), 53 attendues (ou 0 si déjà fait). Rien n''a été changé.', n;
  end if;
  raise notice 'Correction de la période : % ligne(s) à sauvegarder puis passer à « jour ».', n;

  insert into public.sauvegarde_20261214_quotidien_periode (id, periode_avant)
  select e.id, e.periode from public.invest_quotidien_elements e
   where e.periode = 'week_end' and (e.date_publication is null or extract(isodow from e.date_publication) not in (6, 7))
  on conflict (id) do nothing;

  update public.invest_quotidien_elements e set periode = 'jour'
   where e.periode = 'week_end' and (e.date_publication is null or extract(isodow from e.date_publication) not in (6, 7))
     and exists (select 1 from public.sauvegarde_20261214_quotidien_periode s where s.id = e.id);
end $$;
