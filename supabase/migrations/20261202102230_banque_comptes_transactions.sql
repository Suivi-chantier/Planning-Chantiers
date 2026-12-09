-- ============================================================================
-- Banque connectée et toutes les factures — tâches 2+3 : comptes bancaires et
-- mouvements importés depuis l'API Business Qonto (comptes Qonto et compte
-- Crédit Agricole relié à Qonto).
--
-- CE QUE CE FICHIER CRÉE (rien d'autre)
--   - comptes_bancaires : un compte par ligne (identifiant Qonto unique, nom,
--     banque qonto / externe, IBAN complet, devise, solde et sa date, dernière
--     synchronisation complète, dernière tentative, dernière erreur, actif) ;
--   - transactions_bancaires : un mouvement par ligne (identifiant Qonto
--     unique, compte, montant signé en euros + sens, dates, statut, libellé,
--     contrepartie, référence, catégorie, type d'opération, justificatifs
--     Qonto, réponse Qonto brute de la ligne) ;
--   - qonto_synchro_verrou : UNE seule ligne (id = 1) qui empêche deux
--     passages de la synchronisation de tourner en même temps (passage
--     automatique toutes les 15 minutes + bouton admin futur). Un verrou pris
--     depuis plus de 10 minutes est considéré comme abandonné ;
--   - deux index (compte + date) ;
--   - la RLS et la policy RESTRICTIVE profero_collaborateurs_seulement (copie
--     exacte du modèle de 20261202101044_qonto_connexion.sql) ;
--   - le retrait explicite de tous les droits d'anon et d'authenticated.
--
-- QUI PEUT LIRE : PERSONNE DEPUIS LE NAVIGATEUR, pour l'instant.
--   Aucune policy permissive. Seule la fonction Edge qonto-synchro écrit ces
--   tables, avec la clé service role (côté serveur). L'ouverture en lecture
--   aux administrateurs (décision de François du 02/12/2026 : page Banque
--   visible pour admin seulement) se fera à la tâche 4, avec son accord.
--
-- CE QU'IL NE MODIFIE PAS
--   Aucune table, colonne, policy, fonction ou donnée existante. Aucune
--   fonction, aucun déclencheur, aucun SECURITY DEFINER. Purement additif.
--
-- Retour arrière : sql/202612_banque_comptes_transactions_rollback.sql
-- Vérification  : node scripts/verif-qonto-synchro.mjs (sur GitHub)
-- ============================================================================

create table if not exists public.comptes_bancaires (
  id                       uuid primary key default gen_random_uuid(),
  qonto_id                 text not null unique,
  nom                      text not null,
  banque                   text not null check (banque in ('qonto', 'externe', 'inconnu')),
  iban                     text,
  devise                   text,
  solde                    numeric(14,2),
  solde_le                 timestamptz,
  statut_qonto             text,
  derniere_synchro_le      timestamptz,
  derniere_tentative_le    timestamptz,
  derniere_synchro_erreur  text,
  actif                    boolean not null default true,
  cree_le                  timestamptz not null default now(),
  mis_a_jour_le            timestamptz not null default now()
);

create table if not exists public.transactions_bancaires (
  id                    uuid primary key default gen_random_uuid(),
  qonto_transaction_id  text not null unique,
  compte_id             uuid not null references public.comptes_bancaires(id),
  montant               numeric(14,2) not null,
  sens                  text not null check (sens in ('debit', 'credit')),
  devise                text,
  settled_at            timestamptz,
  emitted_at            timestamptz,
  statut_qonto          text,
  libelle               text,
  contrepartie          text,
  reference             text,
  categorie_qonto       text,
  type_operation        text,
  attachment_ids        jsonb not null default '[]'::jsonb,
  brut                  jsonb not null,
  importe_le            timestamptz not null default now(),
  mis_a_jour_le         timestamptz not null default now(),
  check ((sens = 'debit' and montant <= 0) or (sens = 'credit' and montant >= 0))
);

create table if not exists public.qonto_synchro_verrou (
  id         smallint primary key default 1 check (id = 1),
  pris_le    timestamptz,
  pris_par   text check (pris_par is null or char_length(pris_par) <= 200),
  libere_le  timestamptz
);
insert into public.qonto_synchro_verrou (id) values (1) on conflict (id) do nothing;

create index if not exists transactions_bancaires_compte_settled_idx
  on public.transactions_bancaires (compte_id, settled_at desc);
create index if not exists transactions_bancaires_compte_emitted_idx
  on public.transactions_bancaires (compte_id, emitted_at desc);

-- ── RLS + policy restrictive collaborateurs, AUCUNE policy permissive ───────
do $do$
declare
  t text;
  tables constant text[] := array['comptes_bancaires', 'transactions_bancaires', 'qonto_synchro_verrou'];
begin
  foreach t in array tables loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists profero_collaborateurs_seulement on public.%I', t);
    execute format('create policy profero_collaborateurs_seulement on public.%I as restrictive for all to authenticated
      using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()))', t);
    -- Fermée au navigateur : ni anon ni authenticated n'ont de droit.
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
end
$do$;
