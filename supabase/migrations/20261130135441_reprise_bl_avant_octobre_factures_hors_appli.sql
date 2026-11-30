-- Reprise « BL d'avril à septembre 2026 clos » (décision de François du
-- 30/11/2026 : « oui clos les 73 BL »).
--
-- Constat le 30/11/2026 : 73 BL / tickets saisis dans l'appli (source mobile),
-- datés du 28/04 au 30/09/2026, « en attente de facture », sans facture
-- rattachée ni remplacement, 15 688,17 € HT, 524 lignes. Les factures
-- fournisseurs ne passent dans l'appli que depuis octobre 2026 : celles de ces
-- BL ont été traitées en dehors. François vérifie les impayés éventuels avec
-- les relevés de compte des fournisseurs, hors appli.
--
-- Ce que fait la reprise : statut_facturation 'en_attente_facture' → 'facture'
-- et une note datée. Lignes, montants et chantiers inchangés → coût chantier
-- inchangé. Sauvegarde datée avant écriture ; exactement 73, sinon annulé.
-- Retour arrière : remettre statut_facturation et notes depuis « avant ».

create table public.sauvegarde_20261130_bl_avant_octobre (
  table_source text not null, id_source uuid not null, avant jsonb not null,
  sauvegarde_le timestamptz not null default now()
);
alter table public.sauvegarde_20261130_bl_avant_octobre enable row level security;
create policy profero_collaborateurs_seulement on public.sauvegarde_20261130_bl_avant_octobre
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
create policy sauvegarde_lecture_bureau on public.sauvegarde_20261130_bl_avant_octobre
  for select to authenticated using ((select not public.est_ouvrier()));

insert into public.sauvegarde_20261130_bl_avant_octobre (table_source, id_source, avant)
select 'commandes', c.id, to_jsonb(c) from public.commandes c
 where c.doc_type in ('bl', 'ticket') and c.date_doc < date '2026-10-01'
   and c.statut_facturation = 'en_attente_facture'
   and c.facture_id is null and c.remplace_par_id is null
   and not exists (select 1 from public.facture_bl b where b.commande_id = c.id);

do $$
declare n int; s numeric;
begin
  select count(*) into n from public.sauvegarde_20261130_bl_avant_octobre;
  if n <> 73 then raise exception 'Reprise interrompue : % document(s) sauvegardé(s) au lieu des 73 attendus', n; end if;

  update public.commandes c
     set statut_facturation = 'facture',
         notes = concat_ws(E'\n', nullif(c.notes, ''),
           '30/11/2026 : BL d''avant octobre 2026, facture traitée hors appli : '
           || 'clos (décision de François du 30/11/2026). Lignes et montants inchangés.')
    from public.sauvegarde_20261130_bl_avant_octobre s
   where s.table_source = 'commandes' and s.id_source = c.id
     and c.statut_facturation = 'en_attente_facture';
  get diagnostics n = row_count;
  if n <> 73 then raise exception 'Reprise interrompue : % document(s) clos au lieu de 73', n; end if;
end $$;
