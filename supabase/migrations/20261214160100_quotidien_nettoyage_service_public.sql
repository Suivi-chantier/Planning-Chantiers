-- 20261214_quotidien_nettoyage_service_public — Quotidien immobilier : retire de la page « Actualités immobilières »
-- les actualités de service-public.fr hors du thème immobilier enregistrées avant le filtre thématique. Fichier
-- identique : sql/20261214_quotidien_nettoyage_service_public.sql et
-- supabase/migrations/20261214160100_quotidien_nettoyage_service_public.sql.
--
-- Ce script SUPPRIME des lignes (après les avoir sauvegardées). Même méthode que
-- sql/20261214_quotidien_nettoyage_legifrance.sql.
--
-- Quelles lignes : EXACTEMENT les 12 éléments listés ci-dessous, par identifiant ET par adresse de l'actualité (clé).
-- La liste a été calculée par scripts/quotidien-nettoyage-liste.mjs, qui applique LE MÊME filtre que la collecte
-- (module pur src/Invest/quotidien/quotidienCollecte.mjs, estDansLeThemeServicePublic = filtre du Journal officiel) à un
-- export en lecture seule de la base du 14/12/2026 (13 éléments service-public). Pas de condition SQL recopiée du
-- filtre : deux filtres finiraient par diverger. Le contrôle verif-quotidien-collecte vérifie que cette liste = ce que
-- le filtre écarte de l'échantillon réel de la page du 14/12/2026.
-- Gardé : A18832 « Loyers impayés et aides au logement : les règles vont évoluer ».
-- Écartés (12) :
--   A19181  Le prix repère de vente de gaz va augmenter de 3,9 % TTC au 1er janvier 2027
--   A17778  Apa à domicile : la participation financière des bénéficiaires…
--   A16993  Les prix du tabac vont augmenter le 1er janvier 2027
--   A17882  Ce qui change en décembre 2026
--   A19180  Un nouveau simulateur pour convertir ses kilowatts en chevaux fiscaux
--   A17952  Quelles sont les dates des soldes d'hiver 2027 ?
--   A19184  Une date limite est instaurée pour le dépôt des demandes de procuration
--   A17915  Quels tarifs pour les timbres et les colis en 2027 ?
--   A17885  Comment bénéficier du chèque énergie en 2027 ?
--   A18602  Pensions de retraite : le calendrier des paiements en 2027
--   A18679  Quels seront les nouveaux tarifs des transports en Île-de-France…
--   A19029  De nouvelles règles pour signaler l'utilisation de l'IA dans un contenu
-- ANIL : non filtrée (spécialisée logement), rien à retirer.
--
-- Garde-fous : (1) une ligne n'est touchée que si son identifiant, sa source (« service_public ») ET sa clé
-- correspondent ; (2) si le nombre de lignes trouvées n'est ni 12 (premier passage) ni 0 (déjà fait), le script
-- s'arrête sans rien changer ; (3) chaque ligne est copiée dans la sauvegarde datée (déjà créée pour le nettoyage
-- Légifrance, réutilisée) AVANT d'être supprimée, et seule une ligne présente dans la sauvegarde est supprimée ;
-- (4) contrôle, copie et suppression sont dans UN SEUL bloc : tout ou rien. Rejouable : un second passage ne fait rien.
--
-- Retour arrière :
--   insert into public.invest_quotidien_elements (id, source_id, cle, titre, lien, resume, date_publication, rubrique,
--     periode, edition, passage_id, cree_le)
--   select id, source_id, cle, titre, lien, resume, date_publication, rubrique, periode, edition, passage_id, cree_le
--   from public.sauvegarde_20261214_quotidien_elements where source_id = 'service_public' on conflict do nothing;

-- 1. Sauvegarde datée (existe déjà en production : créée par le nettoyage Légifrance ; recréée à l'identique sur une
--    base neuve). Réservée aux collaborateurs (deny by default), aucun droit pour anon ni authenticated.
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
  'Sauvegarde du 14/12/2026 : éléments hors du thème immobilier retirés de invest_quotidien_elements (Légifrance : sql/20261214_quotidien_nettoyage_legifrance.sql ; service-public.fr : 20261214160100_quotidien_nettoyage_service_public).';

-- 2. Garde-fou, copie dans la sauvegarde, PUIS suppression des seules lignes sauvegardées et nommées (un seul bloc).
do $$
declare
  n integer;
begin
  create temp table if not exists _quotidien_sp_a_retirer (id uuid primary key, cle text not null);
  truncate _quotidien_sp_a_retirer;
  insert into _quotidien_sp_a_retirer (id, cle) values
    ('014f88eb-de50-4c80-83fc-a292f3c9623e'::uuid, 'https://www.service-public.gouv.fr/particuliers/actualites/A19181'),
    ('031224b5-e16b-414a-b1a6-33ae34da479f'::uuid, 'https://www.service-public.gouv.fr/particuliers/actualites/A17778'),
    ('0c94f027-fe61-47dc-889e-95b422025e88'::uuid, 'https://www.service-public.gouv.fr/particuliers/actualites/A16993'),
    ('14515b52-070a-4c5d-b321-a4bae4d88ee3'::uuid, 'https://www.service-public.gouv.fr/particuliers/actualites/A17882'),
    ('193545f3-21a3-49f0-bc15-ba0d03a537b0'::uuid, 'https://www.service-public.gouv.fr/particuliers/actualites/A19180'),
    ('30addb2e-72cf-4043-816c-843463409d18'::uuid, 'https://www.service-public.gouv.fr/particuliers/actualites/A17952'),
    ('508ec99d-15b1-4c3b-a120-403c237959b0'::uuid, 'https://www.service-public.gouv.fr/particuliers/actualites/A19184'),
    ('53c4c921-1a29-4b4a-b95c-1dba7a1ff606'::uuid, 'https://www.service-public.gouv.fr/particuliers/actualites/A17915'),
    ('bd92be79-ad2f-4a39-9056-8efbfcdd7a77'::uuid, 'https://www.service-public.gouv.fr/particuliers/actualites/A17885'),
    ('cd0e2721-f4f7-4e49-8153-9bf2b09e8bdd'::uuid, 'https://www.service-public.gouv.fr/particuliers/actualites/A18602'),
    ('e2c54897-6810-431f-93da-19e9c55e7d8f'::uuid, 'https://www.service-public.gouv.fr/particuliers/actualites/A18679'),
    ('eb35bd42-8308-4500-a843-aa18b38352f6'::uuid, 'https://www.service-public.gouv.fr/particuliers/actualites/A19029');

  select count(*) into n from public.invest_quotidien_elements e
    join _quotidien_sp_a_retirer l on l.id = e.id and l.cle = e.cle
   where e.source_id = 'service_public';
  if n not in (0, 12) then
    raise exception 'Nettoyage service-public arrêté : % ligne(s) trouvée(s), 12 attendues (ou 0 si déjà fait). Rien n''a été changé.', n;
  end if;
  raise notice 'Nettoyage service-public : % ligne(s) à sauvegarder puis retirer.', n;

  insert into public.sauvegarde_20261214_quotidien_elements (id, source_id, cle, titre, lien, resume, date_publication,
    rubrique, periode, edition, passage_id, cree_le)
  select e.id, e.source_id, e.cle, e.titre, e.lien, e.resume, e.date_publication, e.rubrique, e.periode, e.edition,
         e.passage_id, e.cree_le
    from public.invest_quotidien_elements e
    join _quotidien_sp_a_retirer l on l.id = e.id and l.cle = e.cle
   where e.source_id = 'service_public'
  on conflict (id) do nothing;

  delete from public.invest_quotidien_elements e
   using _quotidien_sp_a_retirer l
   where l.id = e.id and l.cle = e.cle and e.source_id = 'service_public'
     and exists (select 1 from public.sauvegarde_20261214_quotidien_elements s where s.id = e.id);

  drop table _quotidien_sp_a_retirer;
end $$;
