-- ============================================================================
-- RETOUR ARRIÈRE de 20261212170000_reprise_prodhomme_sous_traite.sql
-- (projet « Chantiers sous-traités », tâche 9).
--
-- Remet les deux chantiers PROD'HOMME et le phasage du chantier principal
-- exactement comme avant la reprise, depuis les sauvegardes datées :
--   1. refuse (rien n'est modifié) si les sauvegardes ne sont pas complètes
--      (2 chantiers, 1 phasage) ou si le phasage a été modifié APRÈS la
--      reprise (révision ≠ révision sauvegardée + 1, ou ligne de journal
--      écrite depuis par quelqu'un d'autre) : une saisie faite entre-temps
--      serait perdue ; il faut alors décider au cas par cas ;
--   2. mode_execution des 2 chantiers remis à sa valeur sauvegardée (seule
--      colonne changée par la reprise ; un sous-traitant ou un montant saisi
--      depuis est conservé) ;
--   3. ouvrages du phasage principal remis depuis la sauvegarde (même
--      écriture que l'appli, journal compris : le déclencheur écrit une ligne
--      0 → 100 par tâche sans nom qui revient) ;
--   4. retire du journal d'avancement les 8 lignes de la reprise et les 8
--      lignes que le point 3 vient d'écrire : le journal redevient celui
--      d'avant la reprise (les 8 lignes d'origine du 12/12 n'ont jamais été
--      touchées).
-- Les tables de sauvegarde sont conservées (à supprimer plus tard, par une
-- migration, une fois le retour arrière vérifié).
-- ============================================================================
do $do$
declare
  c_principal constant text := 'prodhomme-les-ponts-de-ce-1796977480088';
  c_reprise   constant text := 'Reprise PROD''HOMME (tâche 9) : tâche sans nom remplacée par « Réalisé par le sous-traitant », avancement inchangé';
  c_retour    constant text := 'Retour arrière de la reprise PROD''HOMME (tâche 9)';
  n integer;
  v_rev_sauvee bigint;
  v_rev bigint;
  v_le timestamptz;
begin
  select count(*) into n from public.sauvegarde_20261212_reprise_prodhomme_chantiers;
  if n <> 2 then raise exception 'Retour arrière : % chantier(s) sauvegardé(s) au lieu de 2, rien n''est modifié', n; end if;
  select count(*), max(revision), max(sauvegarde_le) into n, v_rev_sauvee, v_le
  from public.sauvegarde_20261212_reprise_prodhomme_phasages where chantier_id = c_principal;
  if n <> 1 then raise exception 'Retour arrière : % phasage(s) sauvegardé(s) au lieu de 1, rien n''est modifié', n; end if;

  select p.revision into v_rev from public.phasages p where p.chantier_id = c_principal for update;
  if v_rev is distinct from v_rev_sauvee + 1 then
    raise exception 'Retour arrière : le phasage a été modifié depuis la reprise (révision % au lieu de %), rien n''est modifié', v_rev, v_rev_sauvee + 1;
  end if;
  select count(*) into n from public.avancement_journal
  where chantier_id like 'prodhomme%' and created_at >= v_le and auteur is distinct from c_reprise;
  if n <> 0 then raise exception 'Retour arrière : % ligne(s) de journal écrite(s) depuis la reprise, rien n''est modifié', n; end if;
  select count(*) into n from public.avancement_journal where chantier_id = c_principal and auteur = c_reprise;
  if n <> 8 then raise exception 'Retour arrière : % ligne(s) de journal de la reprise au lieu de 8, rien n''est modifié', n; end if;

  -- 2. Mode d'exécution.
  update public.chantiers c set mode_execution = s.mode_execution
  from public.sauvegarde_20261212_reprise_prodhomme_chantiers s
  where s.id = c.id;
  get diagnostics n = row_count;
  if n <> 2 then raise exception 'Retour arrière : % chantier(s) remis au lieu de 2, tout est annulé', n; end if;

  -- 3. Phasage.
  perform set_config('profero.journal_avancement',
    jsonb_build_object('source', 'correction', 'auteur', c_retour)::text, true);
  update public.phasages p set ouvrages = s.ouvrages, updated_at = now()
  from public.sauvegarde_20261212_reprise_prodhomme_phasages s
  where s.id = p.id;
  get diagnostics n = row_count;
  perform set_config('profero.journal_avancement', '', true);
  if n <> 1 then raise exception 'Retour arrière : % phasage(s) remis au lieu de 1, tout est annulé', n; end if;

  -- 4. Journal.
  delete from public.avancement_journal
  where chantier_id = c_principal and (auteur = c_reprise or (auteur = c_retour and created_at = now()));
  get diagnostics n = row_count;
  if n <> 16 then raise exception 'Retour arrière : % ligne(s) de journal retirée(s) au lieu de 16, tout est annulé', n; end if;
end
$do$;

-- Contrôle après :
--   select id, mode_execution from public.chantiers where id like 'prodhomme%';            -- interne, interne
--   select count(*) from public.avancement_journal where chantier_id like 'prodhomme%';   -- 8 (celles du 12/12)
--   select p.ouvrages = s.ouvrages from public.phasages p
--     join public.sauvegarde_20261212_reprise_prodhomme_phasages s on s.id = p.id;        -- true
