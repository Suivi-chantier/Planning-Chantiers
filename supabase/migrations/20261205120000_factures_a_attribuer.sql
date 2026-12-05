-- ============================================================================
-- Import groupé de factures — tâche 1 : liste « À attribuer ».
-- Projet : docs/projets/import-factures-groupe.md
--
-- CE QUE CE FICHIER CRÉE (rien d'autre)
--   - factures_a_attribuer : une ligne = un PDF déposé par l'import groupé
--     (un PDF = une facture), archivé dans le bucket privé EXISTANT
--     factures-privees (dossier « a_attribuer ») et lu par le même service que
--     la saisie unitaire. La facture y attend son attribution (chantier ou
--     frais généraux, tâche 2) ; elle n'arrive dans `factures` qu'à ce
--     moment-là, par les circuits existants.
--       fichiers            : chemins dans factures-privees (même forme que
--                             factures.fichiers) ;
--       nom_fichier         : nom du fichier d'origine ;
--       empreinte_sha256    : empreinte du contenu, UNIQUE (un même fichier
--                             n'est jamais importé deux fois) ;
--       etat_lecture        : en_attente / lue / illisible, + raison_illisible
--                             (obligatoire si illisible) ;
--       extraction          : lecture brute, même forme que factures.extraction ;
--       fournisseur_id      : fournisseur reconnu (vide si non reconnu),
--       fournisseur_nom_lu, tva_lue : ce qui a été lu sur le document ;
--       numero, date_facture, montant_ht / montant_tva / montant_ttc : vides
--                             (NULL) si illisible, jamais 0 inventé ;
--       doublon_facture_id     : facture déjà enregistrée du même fournisseur
--                                avec le même n° ;
--       doublon_a_attribuer_id : autre ligne de cette liste, même fournisseur
--                                et même n° ;
--       saisi_par, created_at.
--   - deux index (fournisseur + n° pour le contrôle des doublons, date de
--     dépôt pour la liste) ;
--   - la RLS, la policy RESTRICTIVE profero_collaborateurs_seulement (copie
--     exacte du modèle de 20261001150000_profero_collaborateurs_seulement.sql)
--     et la policy permissive bureau_all, COPIE EXACTE de celle de `factures`
--     (lue en base le 05/12/2026 : for all to authenticated, using / with
--     check (select not public.est_ouvrier())). Rien n'est élargi : mêmes
--     droits que sur `factures`, avec en moins les droits du rôle anonyme.
--
-- CE QU'IL NE MODIFIE PAS
--   Aucune table, colonne, policy, fonction ni donnée existante. Aucun bucket
--   créé (factures-privees existe déjà, ses policies sont inchangées). Les
--   clés étrangères vers fournisseurs et factures sont en ON DELETE SET NULL :
--   elles ne bloquent ni ne modifient aucune suppression existante. Aucun
--   chiffre (coûts chantier, encours fournisseurs, frais généraux, tuiles)
--   ne lit cette table. Aucun SECURITY DEFINER, aucun déclencheur.
--
-- Retour arrière : sql/202612_factures_a_attribuer_rollback.sql
-- Vérification  : node scripts/verif-import-factures-groupe.mjs (sur GitHub)
-- ============================================================================

create table public.factures_a_attribuer (
  id                      uuid primary key default gen_random_uuid(),
  fichiers                jsonb not null default '[]'::jsonb
                          check (jsonb_typeof(fichiers) = 'array'),
  nom_fichier             text not null,
  empreinte_sha256        text not null
                          constraint factures_a_attribuer_empreinte_format check (empreinte_sha256 ~ '^[0-9a-f]{64}$'),
  etat_lecture            text not null default 'en_attente'
                          constraint factures_a_attribuer_etat_check check (etat_lecture in ('en_attente', 'lue', 'illisible')),
  raison_illisible        text,
  extraction              jsonb,
  fournisseur_id          uuid references public.fournisseurs (id) on delete set null,
  fournisseur_nom_lu      text,
  tva_lue                 text,
  numero                  text,
  date_facture            date,
  montant_ht              numeric,
  montant_tva             numeric,
  montant_ttc             numeric,
  doublon_facture_id      uuid references public.factures (id) on delete set null,
  doublon_a_attribuer_id  uuid references public.factures_a_attribuer (id) on delete set null,
  saisi_par               text,
  created_at              timestamptz not null default now(),
  constraint factures_a_attribuer_empreinte_unique unique (empreinte_sha256),
  -- Une lecture impossible reste visible, avec sa raison.
  constraint factures_a_attribuer_raison_check check (etat_lecture <> 'illisible' or raison_illisible is not null),
  -- Illisible : ni n°, ni date, ni montant (jamais 0 à la place d'un vide).
  constraint factures_a_attribuer_illisible_vide check (
    etat_lecture <> 'illisible'
    or (numero is null and date_facture is null and montant_ht is null and montant_tva is null and montant_ttc is null)
  )
);

comment on table public.factures_a_attribuer is
  'Import groupé de factures : PDF archivés et lus, en attente d''attribution (chantier ou frais généraux). N''entre dans AUCUN chiffre tant que la facture n''est pas attribuée.';
comment on column public.factures_a_attribuer.empreinte_sha256 is
  'SHA-256 du contenu du PDF : un même fichier n''est jamais importé deux fois.';
comment on column public.factures_a_attribuer.montant_ht is
  'Montant HT lu. Vide si illisible, jamais 0.';

create index factures_a_attribuer_fournisseur_numero_idx
  on public.factures_a_attribuer (fournisseur_id, numero) where fournisseur_id is not null;
create index factures_a_attribuer_created_at_idx
  on public.factures_a_attribuer (created_at desc);

-- ── Droits : réservé aux collaborateurs (deny by default) ──────────────────
alter table public.factures_a_attribuer enable row level security;

create policy profero_collaborateurs_seulement on public.factures_a_attribuer as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));

-- Copie exacte de la policy permissive de `factures` (bureau_all).
create policy bureau_all on public.factures_a_attribuer for all to authenticated
  using ((select not public.est_ouvrier())) with check ((select not public.est_ouvrier()));

-- Le rôle anonyme n'a rien à faire ici.
revoke all on table public.factures_a_attribuer from anon;
grant select, insert, update, delete on table public.factures_a_attribuer to authenticated;
