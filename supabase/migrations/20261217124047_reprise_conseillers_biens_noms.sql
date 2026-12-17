-- Reprise demandée par François le 17/12/2026 (appliquée le 17/12/2026,
-- version 20261217124047) : noms de conseiller saisis de deux façons sur
-- les biens Invest. « Matthieu » -> « Matthieu Fumoleau » (4 biens),
-- « TOM » -> « Tom Fourmond » (1 bien). Sauvegarde des valeurs d'origine
-- dans invest_biens_conseiller_sauvegarde_20261217 (5 lignes).
-- Retour arrière : update public.invest_biens b set conseiller_profero =
--   s.conseiller_profero from public.invest_biens_conseiller_sauvegarde_20261217 s
--   where s.id = b.id;
create table public.invest_biens_conseiller_sauvegarde_20261217 as
  select id, conseiller_profero, now() as sauvegarde_le
  from public.invest_biens where conseiller_profero in ('Matthieu','TOM');
alter table public.invest_biens_conseiller_sauvegarde_20261217 enable row level security;
create policy profero_collaborateurs_seulement on public.invest_biens_conseiller_sauvegarde_20261217
  as restrictive for all to public
  using ((select public.est_collaborateur_actif()))
  with check ((select public.est_collaborateur_actif()));
revoke all on public.invest_biens_conseiller_sauvegarde_20261217 from anon, authenticated;
do $$
declare n int;
begin
  select count(*) into n from public.invest_biens_conseiller_sauvegarde_20261217;
  if n <> 5 then raise exception 'Sauvegarde : % ligne(s) au lieu de 5, reprise annulée', n; end if;
  update public.invest_biens set conseiller_profero = case conseiller_profero
    when 'Matthieu' then 'Matthieu Fumoleau' when 'TOM' then 'Tom Fourmond' end
  where conseiller_profero in ('Matthieu','TOM');
  get diagnostics n = row_count;
  if n <> 5 then raise exception 'Mise à jour : % ligne(s) au lieu de 5, reprise annulée', n; end if;
end $$;
