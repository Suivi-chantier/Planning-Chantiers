-- Rapprochement factures, tâche 11 (cahier §6 cas 1.2) : une commande saisie
-- en un seul achat sous son n° de commande, livrée en PLUSIEURS BL de la
-- facture. L'écran propose de regrouper ces BL sur l'achat (somme des BL =
-- montant saisi) ; l'utilisateur confirme. Plusieurs lignes facture_bl
-- pointent alors vers le même achat.
--
-- Seule modification : public.valider_rapprochement_facture (SECURITY INVOKER,
-- comme avant ; droits, propriétaire et contrôle est_collaborateur_actif()
-- inchangés). Aucune table, colonne, policy ni donnée n'est créée ou réécrite.
-- comptabiliser_couts_facture (SECURITY DEFINER) n'est PAS modifiée.
--
-- Ce qui change dans la validation :
--  1. Un achat utilisé par plusieurs BL de LA MÊME facture n'est plus refusé
--     d'office (« Document utilise plusieurs fois »). Il est accepté seulement
--     si : tous ces BL sont « rapproche » et sans écart accepté ni litige, le
--     montant de l'achat est le même sur chaque ligne, la SOMME des BL égale ce
--     montant (± tolérance du fournisseur), et la somme des ecart_ht du groupe
--     égale l'écart réel du groupe (l'écran le porte sur le premier BL, 0 sur
--     les autres : comptabiliser_couts_facture ne compte donc l'écart qu'une
--     fois). Sinon : « Regroupement non conforme ».
--  2. Pour ces BL regroupés, la comparaison montant BL / montant achat ligne à
--     ligne est remplacée par celle du groupe (point 1). BL seul : inchangé.
--  3. Un achat déjà lié à une AUTRE facture reste refusé (inchangé).
--  4. Contrôle de concurrence : nombre d'achats passés en « facture » comparé
--     au nombre d'achats DISTINCTS de la facture (et non plus au nombre de BL).
-- Tout le reste est identique à la version du 28/11/2026
-- (20261128022000_frais_facture_frais_generaux).

create or replace function public.valider_rapprochement_facture(p_facture_id uuid)
 returns jsonb
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare f public.factures%rowtype; n integer; tol numeric;
begin
 if not public.est_collaborateur_actif() then raise exception 'Acces refuse'; end if;
 select * into f from public.factures where id=p_facture_id for update;
 if not found then raise exception 'Facture introuvable'; end if;
 if f.statut='rapprochee' then return jsonb_build_object('statut','deja_validee'); end if;
 if f.statut='archivee' then raise exception 'Facture archivee'; end if;
 if not exists(select 1 from public.facture_bl where facture_id=f.id) then raise exception 'Aucun BL'; end if;
 tol := coalesce((select tolerance_ht from public.fournisseurs where id=f.fournisseur_id),0.05);
 if exists(
   select 1 from public.facture_bl b left join public.commandes c on c.id=b.commande_id
   where b.facture_id=f.id and (c.id is null or c.fournisseur_id is distinct from f.fournisseur_id
     or c.statut_facturation <> 'en_attente_facture' or c.facture_id is not null
     or (b.statut <> 'rapproche' and not (b.statut='ecart' and b.resolution='accepte' and nullif(btrim(b.justification),'') is not null))
     or b.montant_ht is null or b.montant_commande_ht is null
     -- BL seul sur son achat : comparaison ligne à ligne (inchangée).
     or (not exists(select 1 from public.facture_bl o where o.facture_id=f.id and o.commande_id=b.commande_id and o.id<>b.id)
       and abs(b.montant_ht-b.montant_commande_ht)>tol
       and not (b.resolution='accepte' and nullif(btrim(b.justification),'') is not null)))
 ) then raise exception 'Liaisons non conformes ou ambiguës'; end if;
 -- Regroupement : plusieurs BL de cette facture sur le même achat.
 if exists(
   select 1 from public.facture_bl b where b.facture_id=f.id and b.commande_id is not null
   group by b.commande_id having count(*)>1 and (
     bool_or(b.statut <> 'rapproche') or bool_or(b.resolution is not null)
     or count(distinct b.montant_commande_ht)<>1
     or abs(sum(b.montant_ht)-max(b.montant_commande_ht))>tol
     or abs(sum(coalesce(b.ecart_ht,0))-(sum(b.montant_ht)-max(b.montant_commande_ht)))>0.01)
 ) then raise exception 'Regroupement non conforme : la somme des BL doit etre egale au montant de l''achat'; end if;
 if exists(select 1 from public.facture_bl b join public.facture_bl o on o.commande_id=b.commande_id and o.facture_id<>b.facture_id where b.facture_id=f.id)
 then raise exception 'Document utilise plusieurs fois'; end if;
 if exists(select 1 from public.facture_frais where facture_id=f.id and ((imputation='chantier' and chantier_id is null) or nullif(btrim(justification),'') is null)) then
   raise exception 'Frais non affectes : choisir un chantier et justifier avant validation';
 end if;
 if f.montant_ht is null or abs(f.montant_ht
   -coalesce((select sum(montant_ht) from public.facture_bl where facture_id=f.id),0)
   -coalesce((select sum(montant_ht) from public.facture_frais where facture_id=f.id),0))
   >tol
 then raise exception 'Total HT incoherent'; end if;
 update public.commandes set statut_facturation='facture',facture_id=f.id
 where id in(select commande_id from public.facture_bl where facture_id=f.id)
 and facture_id is null and statut_facturation='en_attente_facture';
 get diagnostics n = row_count;
 if n<>(select count(distinct commande_id) from public.facture_bl where facture_id=f.id) then
   raise exception 'Conflit concurrent : commande déjà affectée';
 end if;
 update public.commande_lignes set prix_verrouille=true where commande_id in
 (select commande_id from public.facture_bl where facture_id=f.id);
 update public.factures set statut='rapprochee',
 statut_rapprochement=case when exists(select 1 from public.facture_bl where facture_id=f.id and resolution='accepte') then 'cloturee_avec_ecarts' else 'conforme' end where id=f.id;
 perform public.comptabiliser_couts_facture(f.id);
 return jsonb_build_object('statut','conforme','documents',n);
end $function$;
