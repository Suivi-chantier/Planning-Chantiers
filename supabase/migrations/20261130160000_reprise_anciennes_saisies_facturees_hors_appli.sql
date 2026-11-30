-- Reprise « anciennes saisies facturées hors appli » (décision de François du
-- 30/11/2026, réponse « 2 » : clore pour de bon les anciennes saisies).
--
-- Constat sur la base le 30/11/2026 : 225 documents repris de l'ancien outil
-- (source 'migration'), tous des BL, saisis entre le 20/04 et le 15/06/2026,
-- sans n° ni date de document, tous « en attente de facture », aucun rattaché
-- à une facture, à un BL de facture, à un remplacement ou à un bon de commande.
-- Leurs factures n'ont jamais été passées dans l'appli (une seule facture en
-- base avant juillet 2026) : elles ont été traitées en dehors. Ils encombrent
-- la page « BL en attente de facture » (225 documents sur 307).
--
-- Ce que fait la reprise : statut_facturation 'en_attente_facture' → 'facture'
-- et une note datée sur chaque document. Rien d'autre : lignes, montants,
-- chantiers inchangés (225 lignes, 11 540,94 € HT) → coût chantier inchangé.
-- Encours fournisseurs et Achats par mois excluent déjà la source 'migration'.
--
-- Garde-fous : sauvegarde datée avant écriture (policies
-- profero_collaborateurs_seulement et sauvegarde_lecture_bureau) ; seuls les
-- documents encore dans l'état constaté sont sauvegardés puis écrits ;
-- exactement 225, sinon tout est annulé.
-- Retour arrière : remettre statut_facturation et notes depuis « avant ».

create table public.sauvegarde_20261130_anciennes_saisies (
  table_source text not null, id_source uuid not null, avant jsonb not null,
  sauvegarde_le timestamptz not null default now()
);
alter table public.sauvegarde_20261130_anciennes_saisies enable row level security;
create policy profero_collaborateurs_seulement on public.sauvegarde_20261130_anciennes_saisies
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
create policy sauvegarde_lecture_bureau on public.sauvegarde_20261130_anciennes_saisies
  for select to authenticated using ((select not public.est_ouvrier()));

insert into public.sauvegarde_20261130_anciennes_saisies (table_source, id_source, avant)
select 'commandes', c.id, to_jsonb(c) from public.commandes c
 where c.source = 'migration' and c.doc_type = 'bl'
   and c.statut_facturation = 'en_attente_facture'
   and c.facture_id is null and c.remplace_par_id is null and c.livre_bon_commande_id is null
   and not exists (select 1 from public.facture_bl b where b.commande_id = c.id)
   and not exists (select 1 from public.commandes x where x.remplace_par_id = c.id or x.livre_bon_commande_id = c.id);

do $$
declare n int;
begin
  select count(*) into n from public.sauvegarde_20261130_anciennes_saisies;
  if n <> 225 then raise exception 'Reprise interrompue : % document(s) sauvegardé(s) au lieu des 225 attendus', n; end if;

  update public.commandes c
     set statut_facturation = 'facture',
         notes = concat_ws(E'\n', nullif(c.notes, ''),
           '30/11/2026 : ancienne saisie (avant l''appli), facture traitée hors appli : '
           || 'close (décision de François du 30/11/2026). Lignes et montants inchangés.')
    from public.sauvegarde_20261130_anciennes_saisies s
   where s.table_source = 'commandes' and s.id_source = c.id
     and c.statut_facturation = 'en_attente_facture';
  get diagnostics n = row_count;
  if n <> 225 then raise exception 'Reprise interrompue : % document(s) clos au lieu de 225', n; end if;
end $$;
