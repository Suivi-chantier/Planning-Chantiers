-- ============================================================================
-- Pôle Énergie, tâche 1.2 — les unités d'une fiche de mise en service signée
-- entrent dans le parc d'équipements (docs/projets/pole-energie.md, étape 1).
--
-- Additive : une fonction de déclencheur ORDINAIRE (plpgsql, search_path vide,
-- PAS SECURITY DEFINER) et un déclencheur AFTER UPDATE sur
-- public.chantier_mises_en_service_clim. Aucune table, colonne, règle d'accès
-- (policy), droit (grant) ni fonction existante n'est créé ou modifié ; aucune
-- donnée existante n'est réécrite (0 fiche signée le 17/12/2026).
--
-- Pourquoi en base (et pas dans l'application) : l'ajout au parc se fait dans
-- la MÊME transaction que la signature. Soit les deux sont écrits, soit aucun :
-- une coupure entre la signature et l'ajout ne peut rien perdre, et aucun
-- rattrapage n'est nécessaire. Le déclencheur s'exécute avec les droits de
-- l'utilisateur qui fait signer : la règle « bureau » (tous sauf les ouvriers)
-- qui l'autorise à signer la fiche est la même que celle qui l'autorise à
-- écrire dans le parc ; ouvriers et comptes sans fiche ne peuvent ni l'un ni
-- l'autre.
--
-- Ce que fait le déclencheur, au seul passage 'brouillon' → 'signee' :
--   1. une ligne de public.energie_equipements par unité du contenu FIGÉ
--      (contenu_signe->'unites'), jamais du brouillon :
--        mise_en_service_id = id de la fiche, mise_en_service_unite = rang de
--        l'unité dans contenu_signe (0, 1, 2…) ; l'index unique
--        energie_equipements_unite_fiche_uniq + « on conflict do nothing » :
--        une unité n'entre qu'une fois ;
--        client : client du chantier, sinon de l'opération (même règle que
--        clientEffectifId) ; nom affiché = client figé dans la fiche, sinon
--        celui de la fiche client, sinon « Client non renseigné (chantier …) »
--        (une absence reste visible) ;
--        adresse : figée dans la fiche, sinon celle de l'opération ;
--        type, marque, modèle, n° de série ; puissance : absente de la fiche,
--        laissée vide ;
--        fluide : type, ou la précision saisie pour un fluide « autre » ;
--        date de mise en service : date d'intervention, sinon date de
--        signature (heure de Paris) ; fin de garantie : vide (« non
--        renseignée ») ;
--   2. charge : la fiche n'a qu'une charge pour tout le circuit (charge usine
--      + complément, arrondie au gramme comme chargeTotale()). Elle est portée
--      par l'unité extérieure s'il n'y en a qu'une ; les unités intérieures
--      restent sans charge ; avec plusieurs unités extérieures, aucune ne la
--      reçoit (pas de répartition au hasard) : la page Parc affiche « charge
--      du circuit à répartir » ;
--   3. fiche refaite (refait_depuis) : les équipements encore au parc de la
--      fiche remplacée sont « retirés du parc » à la date de la nouvelle mise
--      en service, motif « Remplacé par la mise en service du JJ/MM/AAAA ».
--
-- Retour arrière : sql/202612_energie_parc_alimentation_rollback.sql
-- ============================================================================

create function public.energie_parc_depuis_mise_en_service()
returns trigger language plpgsql set search_path = '' as $$
declare
  c            jsonb := new.contenu_signe;
  v_date       date;
  v_type_fl    text;
  v_fluide     text;
  v_usine      numeric;
  v_complement numeric;
  v_charge     numeric;
  v_nb_ext     integer;
  v_chantier   record;
  v_client_id  uuid;
  v_client_nom text;
  v_adresse    text;
  v_unite      jsonb;
  v_rang       bigint;
  v_type       text;
begin
  if c is null or jsonb_typeof(c) <> 'object' then
    return null;
  end if;

  -- date de mise en service : date d'intervention figée, sinon date de signature
  if coalesce(c->>'date_intervention', '') ~ '^\d{4}-\d{2}-\d{2}$' then
    v_date := (c->>'date_intervention')::date;
  else
    v_date := (coalesce(new.signee_le, now()) at time zone 'Europe/Paris')::date;
  end if;

  -- fluide : type, ou précision d'un fluide « autre »
  v_type_fl := nullif(btrim(coalesce(c->'fluide'->>'type', '')), '');
  v_fluide := case when v_type_fl = 'autre' then nullif(btrim(coalesce(c->'fluide'->>'precision', '')), '') else v_type_fl end;

  -- charge du circuit = charge usine + complément (nombres saisis, sinon inconnue)
  if jsonb_typeof(c->'fluide'->'charge_usine_kg') = 'number' then v_usine := (c->'fluide'->>'charge_usine_kg')::numeric; end if;
  if jsonb_typeof(c->'fluide'->'complement_kg') = 'number' then v_complement := (c->'fluide'->>'complement_kg')::numeric; end if;
  if v_usine is not null and v_complement is not null and v_usine + v_complement >= 0 then
    v_charge := round(v_usine + v_complement, 3);
  end if;

  select count(*) into v_nb_ext
    from jsonb_array_elements(case when jsonb_typeof(c->'unites') = 'array' then c->'unites' else '[]'::jsonb end) u
   where u->>'type' = 'exterieure';

  -- client et adresse : fiche figée, sinon chantier / opération
  select ch.nom, ch.client_id, op.client_id as op_client_id, op.adresse as op_adresse into v_chantier
    from public.chantiers ch left join public.operations op on op.id = ch.operation_id
   where ch.id = new.chantier_id;
  v_client_id := coalesce(v_chantier.client_id, v_chantier.op_client_id);
  v_client_nom := nullif(btrim(coalesce(c->>'client', '')), '');
  if v_client_nom is null and v_client_id is not null then
    select nullif(btrim(case when cl.type = 'societe' then coalesce(cl.raison_sociale, '')
                             else concat_ws(' ', nullif(btrim(cl.prenom), ''), nullif(btrim(cl.nom), '')) end), '')
      into v_client_nom
      from public.clients cl where cl.id = v_client_id;
  end if;
  if v_client_nom is null then
    v_client_nom := 'Client non renseigné (chantier « ' || coalesce(nullif(btrim(coalesce(c->'chantier'->>'nom', v_chantier.nom, '')), ''), new.chantier_id) || ' »)';
  end if;
  v_adresse := coalesce(nullif(btrim(coalesce(c->>'adresse', '')), ''), nullif(btrim(coalesce(v_chantier.op_adresse, '')), ''));

  -- 3. fiche refaite : les équipements de la fiche remplacée quittent le parc
  if new.refait_depuis is not null then
    update public.energie_equipements
       set retire_le = v_date,
           retrait_motif = 'Remplacé par la mise en service du ' || to_char(v_date, 'DD/MM/YYYY'),
           updated_by = new.signee_par
     where mise_en_service_id = new.refait_depuis
       and retire_le is null;
  end if;

  -- 1. et 2. une ligne par unité du contenu figé, une seule fois
  for v_unite, v_rang in
    select u, n - 1
      from jsonb_array_elements(case when jsonb_typeof(c->'unites') = 'array' then c->'unites' else '[]'::jsonb end)
           with ordinality as t(u, n)
  loop
    v_type := case when v_unite->>'type' = 'exterieure' then 'exterieure' else 'interieure' end;
    insert into public.energie_equipements (
      client_id, client_nom, adresse, chantier_id, mise_en_service_id, mise_en_service_unite,
      type_unite, marque, modele, numero_serie, puissance_kw, fluide, charge_kg,
      date_mise_en_service, fin_garantie, created_by, updated_by
    ) values (
      v_client_id, v_client_nom, v_adresse, new.chantier_id, new.id, v_rang,
      v_type,
      nullif(btrim(coalesce(v_unite->>'marque', '')), ''),
      nullif(btrim(coalesce(v_unite->>'modele', '')), ''),
      nullif(btrim(coalesce(v_unite->>'numero_serie', '')), ''),
      null,
      v_fluide,
      case when v_type = 'exterieure' and v_nb_ext = 1 then v_charge else null end,
      v_date, null, new.signee_par, new.signee_par
    )
    on conflict (mise_en_service_id, mise_en_service_unite) where mise_en_service_id is not null do nothing;
  end loop;

  return null;
end $$;

comment on function public.energie_parc_depuis_mise_en_service() is
  'Pôle Énergie (tâche 1.2) : à la signature d''une fiche de mise en service clim, ses unités entrent dans le parc (energie_equipements), une seule fois ; fiche refaite → équipements de l''ancienne retirés. Fonction ordinaire : elle s''exécute avec les droits de l''utilisateur qui fait signer.';

create trigger chantier_mises_en_service_clim_vers_parc
  after update of statut on public.chantier_mises_en_service_clim
  for each row
  when (old.statut = 'brouillon' and new.statut = 'signee')
  execute function public.energie_parc_depuis_mise_en_service();
