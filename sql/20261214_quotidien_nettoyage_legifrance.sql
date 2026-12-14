-- sql/20261214_quotidien_nettoyage_legifrance.sql — Quotidien immobilier : retire de la page « Actualités
-- immobilières » les textes du Journal officiel hors du thème immobilier enregistrés avant le filtre thématique
-- (premier passage réel de Légifrance, 14/12/2026 : 50 textes enregistrés, dont avis de vacance d'emploi,
-- nominations, délégations de signature, crédits budgétaires, informations parlementaires…).
--
-- À NE PAS APPLIQUER sans accord : ce script SUPPRIME des lignes (après les avoir sauvegardées).
--
-- Quelles lignes : EXACTEMENT les 44 éléments listés ci-dessous, par identifiant ET par clé Légifrance (JORFTEXT…).
-- La liste a été calculée par scripts/quotidien-nettoyage-liste.mjs, qui applique LE MÊME filtre que la collecte
-- (module pur src/Invest/quotidien/quotidienCollecte.mjs, estDansLeThemeJo) à un export en lecture seule de la base
-- du 14/12/2026. Pas de condition SQL recopiée du filtre : deux filtres finiraient par diverger. Le contrôle
-- verif-quotidien-collecte vérifie que cette liste = ce que le filtre écarte de l'échantillon réel du 14/12/2026.
-- Judilibre : la décision enregistrée (3e chambre civile, vente d'immeuble à construire) reste ; rien à retirer.
--
-- Garde-fous : (1) une ligne n'est touchée que si son identifiant, sa source (« legifrance ») ET sa clé
-- correspondent ; (2) si le nombre de lignes trouvées n'est ni 44 (premier passage) ni 0 (déjà fait), le script
-- s'arrête sans rien changer ; (3) chaque ligne est copiée dans la sauvegarde datée AVANT d'être supprimée, et
-- seule une ligne présente dans la sauvegarde est supprimée. Rejouable : un second passage ne fait rien.
--
-- Retour arrière :
--   insert into public.invest_quotidien_elements (id, source_id, cle, titre, lien, resume, date_publication, rubrique,
--     periode, edition, passage_id, cree_le)
--   select id, source_id, cle, titre, lien, resume, date_publication, rubrique, periode, edition, passage_id, cree_le
--   from public.sauvegarde_20261214_quotidien_elements on conflict do nothing;

begin;

-- 1. Sauvegarde datée : mêmes colonnes + sauvegarde_le ; réservée aux collaborateurs (deny by default), aucun droit
--    pour anon ni authenticated (lisible du seul serveur).
create table if not exists public.sauvegarde_20261214_quotidien_elements (
  id               uuid primary key,
  source_id        text not null,
  cle              text not null,
  titre            text not null,
  lien             text not null,
  resume           text,
  date_publication date,
  rubrique         text not null,
  periode          text not null,
  edition          date not null,
  passage_id       uuid,
  cree_le          timestamptz not null,
  sauvegarde_le    timestamptz not null default now()
);
alter table public.sauvegarde_20261214_quotidien_elements enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'sauvegarde_20261214_quotidien_elements'
                 and policyname = 'profero_collaborateurs_seulement') then
    create policy profero_collaborateurs_seulement on public.sauvegarde_20261214_quotidien_elements
      as restrictive for all to authenticated
      using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
  end if;
end $$;
revoke all on public.sauvegarde_20261214_quotidien_elements from public, anon, authenticated;
comment on table public.sauvegarde_20261214_quotidien_elements is
  'Sauvegarde du 14/12/2026 : textes Légifrance hors du thème immobilier retirés de invest_quotidien_elements (sql/20261214_quotidien_nettoyage_legifrance.sql).';

-- 2. Liste des éléments à retirer (identifiant, clé Légifrance), calculée par scripts/quotidien-nettoyage-liste.mjs.
create temp table _quotidien_a_retirer (id uuid primary key, cle text not null) on commit drop;
insert into _quotidien_a_retirer (id, cle) values
  ('8b2a1870-9d1d-4729-8f7a-7785b8e7b172'::uuid, 'JORFTEXT000055207752'),
  ('7e2a7f9c-5481-4f07-afe6-523cd4dcd538'::uuid, 'JORFTEXT000055207884'),
  ('4406932e-7872-45b1-8adf-e005e7784ea3'::uuid, 'JORFTEXT000055207984'),
  ('26f919d7-40db-485e-b24d-ee4fcae26eeb'::uuid, 'JORFTEXT000055208062'),
  ('7d0e947b-6fef-4ba8-bbba-e37870fbead3'::uuid, 'JORFTEXT000055222394'),
  ('cb827514-5abf-4657-bf3e-c0120da9519d'::uuid, 'JORFTEXT000055222414'),
  ('c614c6ba-13cc-4b5a-86eb-749e0b7fe25a'::uuid, 'JORFTEXT000055222716'),
  ('b86535a0-c646-4411-b91e-a675f8d722b2'::uuid, 'JORFTEXT000055222918'),
  ('0a489a10-c3e7-4b28-9024-6ec44ed0a6e0'::uuid, 'JORFTEXT000055222927'),
  ('a6878710-0338-46ea-99c7-62e4c32c222c'::uuid, 'JORFTEXT000055222929'),
  ('9693b4ee-041f-4f39-b6c2-41993c3e7fb3'::uuid, 'JORFTEXT000055222966'),
  ('accb928f-b662-4286-82d3-5a24c0c2ea06'::uuid, 'JORFTEXT000055223014'),
  ('578893f0-f115-4e37-a99e-d596ba767a58'::uuid, 'JORFTEXT000055223523'),
  ('e497d00c-6c74-4e3b-90a9-b2fc798fd651'::uuid, 'JORFTEXT000055224227'),
  ('98250d91-abd3-476f-9c6e-72d5368695db'::uuid, 'JORFTEXT000055224233'),
  ('e874d09f-3335-4530-8ff5-3ce9af5c87f3'::uuid, 'JORFTEXT000055224240'),
  ('5d9ed6d6-6780-460b-bd15-3f82880c83b0'::uuid, 'JORFTEXT000055224242'),
  ('91f66aa2-94d5-4a98-95d3-f9e57f0c23d9'::uuid, 'JORFTEXT000055224248'),
  ('1b1d14ec-164b-4dd5-ad9e-8dd2895f3537'::uuid, 'JORFTEXT000055224292'),
  ('cdad76e3-0aa0-4514-be82-97d769cc61d3'::uuid, 'JORFTEXT000055233440'),
  ('74025e6d-6de3-4df3-a2a6-449f5c3bde5c'::uuid, 'JORFTEXT000055234008'),
  ('5b91373c-b7b1-4b8c-9dc4-52a75648176a'::uuid, 'JORFTEXT000055234039'),
  ('4c175542-a191-451e-b7bb-ed84b4c46062'::uuid, 'JORFTEXT000055234070'),
  ('9fd9daed-6118-4921-8b44-48b948203c2a'::uuid, 'JORFTEXT000055240227'),
  ('01134210-7cc0-46d5-b6ce-04aab069ec03'::uuid, 'JORFTEXT000055240285'),
  ('9626f4de-b707-4986-b8b2-92a288444930'::uuid, 'JORFTEXT000055240410'),
  ('8d0defa0-d61d-4583-bc24-4fdb3af5a4cb'::uuid, 'JORFTEXT000055240610'),
  ('1f14ee3b-b98e-446c-b6da-cf30eaed0950'::uuid, 'JORFTEXT000055240639'),
  ('6b44b354-28c9-462a-bd9e-8d9f3a97ce19'::uuid, 'JORFTEXT000055240845'),
  ('fee2ac26-0c74-4fa1-8ab1-73c8020fa50c'::uuid, 'JORFTEXT000055241021'),
  ('aac63438-37d8-4bf4-a63b-3a0fbc4517d9'::uuid, 'JORFTEXT000055241023'),
  ('f351c7a3-0e2d-4718-b738-306874014d3e'::uuid, 'JORFTEXT000055241028'),
  ('2b4c9151-caf8-4438-9e3a-1d4313aa4ce8'::uuid, 'JORFTEXT000055241098'),
  ('f966dc78-5ab3-449a-ba67-6b3e0e040d3c'::uuid, 'JORFTEXT000055241144'),
  ('130e2c96-984c-4b69-b656-db70a5de84b2'::uuid, 'JORFTEXT000055241207'),
  ('5789cc49-238b-484d-b396-35b1d110854e'::uuid, 'JORFTEXT000055241416'),
  ('4c02660d-d555-4c57-a067-23e07ac4e0e4'::uuid, 'JORFTEXT000055241495'),
  ('bcfc3169-13e5-4ac7-a972-4c02b3187300'::uuid, 'JORFTEXT000055241670'),
  ('cc4bedf6-f13f-4dae-9999-c33de4f8c34e'::uuid, 'JORFTEXT000055241825'),
  ('07abda35-c782-43c3-a123-8f6a8107e17c'::uuid, 'JORFTEXT000055243607'),
  ('3e888215-3e35-44de-ab75-7dc83b55e57a'::uuid, 'JORFTEXT000055243615'),
  ('b718f248-4f86-4eb0-ae70-ed19c6566229'::uuid, 'JORFTEXT000055243671'),
  ('f02aa89d-aedf-43cf-b0f5-27c9d9772630'::uuid, 'JORFTEXT000055243738'),
  ('3d7fbe6e-43d2-4c69-8212-0150137a32e5'::uuid, 'JORFTEXT000055243861');

-- 3. Garde-fou : 44 lignes trouvées (premier passage) ou 0 (déjà fait) ; sinon arrêt, rien n'est changé.
do $$
declare n integer;
begin
  select count(*) into n from public.invest_quotidien_elements e
    join _quotidien_a_retirer l on l.id = e.id and l.cle = e.cle
   where e.source_id = 'legifrance';
  if n not in (0, 44) then
    raise exception 'Nettoyage arrêté : % ligne(s) trouvée(s), 44 attendues (ou 0 si déjà fait). Rien n''a été changé.', n;
  end if;
  raise notice 'Nettoyage du quotidien : % ligne(s) à sauvegarder puis retirer.', n;
end $$;

-- 4. Copie dans la sauvegarde, PUIS suppression des seules lignes sauvegardées.
insert into public.sauvegarde_20261214_quotidien_elements (id, source_id, cle, titre, lien, resume, date_publication,
  rubrique, periode, edition, passage_id, cree_le)
select e.id, e.source_id, e.cle, e.titre, e.lien, e.resume, e.date_publication, e.rubrique, e.periode, e.edition,
       e.passage_id, e.cree_le
  from public.invest_quotidien_elements e
  join _quotidien_a_retirer l on l.id = e.id and l.cle = e.cle
 where e.source_id = 'legifrance'
on conflict (id) do nothing;

delete from public.invest_quotidien_elements e
 using _quotidien_a_retirer l
 where l.id = e.id and l.cle = e.cle and e.source_id = 'legifrance'
   and exists (select 1 from public.sauvegarde_20261214_quotidien_elements s where s.id = e.id);

commit;
