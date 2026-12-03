-- ============================================================================
-- Banque connectée et toutes les factures — tâche 5 : mouvements « pas de
-- justificatif attendu » (virements entre nos comptes, salaires, URSSAF,
-- impôts, échéances d'emprunt, frais bancaires…).
--
-- CE QUE CE FICHIER CRÉE (rien d'autre)
--   - banque_regles_justificatif : règles MODIFIABLES qui classent un débit
--     « pas de justificatif attendu ». Une règle porte un critère (type
--     d'opération donné par la banque, catégorie Qonto, mot du libellé, ou
--     expression), un motif lisible, et son application :
--       automatique  → le débit passe « non requis » sans confirmation ;
--       proposition  → le débit passe « à confirmer » : un admin confirme ou
--                      refuse (proposer, jamais imposer) ;
--   - banque_justificatif_decisions : la décision humaine par mouvement
--     (« non requis » avec motif, ou « à justifier » = proposition refusée),
--     rattachée à l'identifiant Qonto du mouvement. Rangée À PART de
--     transactions_bancaires, que la synchronisation réécrit toutes les
--     15 minutes ;
--   - les règles génériques initiales (organismes publics et formats de
--     relevé, aucun fournisseur ni personne) ;
--   - la RLS et la policy RESTRICTIVE profero_collaborateurs_seulement (copie
--     exacte du modèle de 20261202102230_banque_comptes_transactions.sql) ;
--   - le retrait explicite de tous les droits d'anon et d'authenticated.
--
-- QUI PEUT LIRE / ÉCRIRE : PERSONNE DEPUIS LE NAVIGATEUR, pour l'instant.
--   Aucune policy permissive. L'ouverture aux administrateurs (lecture et
--   écriture des décisions et des règles) est dans une migration SÉPARÉE,
--   *_banque_justificatif_ecriture_admin.sql, appliquée seulement après
--   l'accord de François (droits d'accès = arrêt obligatoire).
--
-- CE QU'IL NE MODIFIE PAS
--   Aucune table, colonne, policy, fonction ou donnée existante. Aucune
--   fonction, aucun déclencheur, aucun SECURITY DEFINER. Purement additif.
--
-- Retour arrière : sql/202612_banque_justificatif_regles_decisions_rollback.sql
-- Vérification  : node scripts/verif-banque-justificatif.mjs (sur GitHub)
-- ============================================================================

create table if not exists public.banque_regles_justificatif (
  id                        uuid primary key default gen_random_uuid(),
  critere                   text not null check (critere in ('type_operation', 'categorie_qonto', 'texte', 'expression')),
  valeur                    text not null check (char_length(valeur) between 1 and 200),
  seulement_type_operation  text check (seulement_type_operation is null or char_length(seulement_type_operation) <= 50),
  motif                     text not null check (char_length(motif) between 1 and 200),
  application               text not null default 'proposition' check (application in ('automatique', 'proposition')),
  actif                     boolean not null default true,
  ordre                     integer not null default 100,
  cree_le                   timestamptz not null default now(),
  cree_par                  uuid default auth.uid(),
  mis_a_jour_le             timestamptz not null default now()
);

create table if not exists public.banque_justificatif_decisions (
  id                    uuid primary key default gen_random_uuid(),
  qonto_transaction_id  text not null unique,
  decision              text not null check (decision in ('non_requis', 'a_justifier')),
  motif                 text not null check (char_length(motif) between 1 and 300),
  proposition           text check (proposition is null or char_length(proposition) <= 300),
  decide_par            uuid default auth.uid(),
  decide_le             timestamptz not null default now()
);

-- ── Règles génériques initiales ─────────────────────────────────────────────
-- Automatiques : seulement les frais que la banque inscrit elle-même comme
-- tels (type d'opération posé par la banque, pas deviné) : le relevé fait foi.
-- Tout le reste est PROPOSÉ et attend une confirmation.
insert into public.banque_regles_justificatif (critere, valeur, seulement_type_operation, motif, application, ordre)
select v.critere, v.valeur, v.seul, v.motif, v.application, v.ordre
from (values
  ('type_operation',  'qonto_fee',                  null,       'Frais bancaires Qonto (le relevé fait foi)',            'automatique', 10),
  ('type_operation',  'external_fees',              null,       'Frais bancaires (le relevé fait foi)',                  'automatique', 11),
  ('texte',           'FRAIS CARTE A L ETRANGER',   null,       'Commission bancaire sur paiement carte',                'proposition', 20),
  ('categorie_qonto', 'fees',                       null,       'Frais bancaires (catégorie Qonto)',                     'proposition', 21),
  ('categorie_qonto', 'treasury_and_interco',       null,       'Virement entre nos comptes (catégorie Qonto)',          'proposition', 30),
  ('texte',           'VIREMENT INTERNE',           null,       'Virement entre nos comptes',                            'proposition', 31),
  ('categorie_qonto', 'salary',                     null,       'Salaire',                                               'proposition', 40),
  ('texte',           'SALAIRE',                    'transfer', 'Salaire',                                               'proposition', 41),
  ('texte',           'URSSAF',                     null,       'Cotisations sociales (URSSAF)',                         'proposition', 50),
  ('texte',           'PRO BTP',                    null,       'Caisse sociale du BTP',                                 'proposition', 51),
  ('texte',           'PROBTP',                     null,       'Caisse sociale du BTP',                                 'proposition', 52),
  ('texte',           'CIBTP',                      null,       'Caisse congés payés du BTP',                            'proposition', 53),
  ('texte',           'AGIRC ARRCO',                null,       'Retraite complémentaire',                               'proposition', 54),
  ('texte',           'RETRAITE',                   null,       'Retraite complémentaire',                               'proposition', 55),
  ('texte',           'PREVOYANCE',                 null,       'Prévoyance',                                            'proposition', 56),
  ('categorie_qonto', 'tax',                        null,       'Impôts et taxes (catégorie Qonto)',                     'proposition', 60),
  ('texte',           'FINANCES PUBLIQUES',         null,       'Impôts et taxes (DGFIP)',                               'proposition', 61),
  ('texte',           'DGFIP',                      null,       'Impôts et taxes (DGFIP)',                               'proposition', 62),
  ('texte',           'TRESOR PUBLIC',              null,       'Impôts et taxes',                                       'proposition', 63),
  ('expression',      '^\d{8,}\s+\d{2}/\d{2}/\d{2}\s+(CAPITAL|INTERETS)\b', null, 'Échéance d''emprunt (capital ou intérêts)', 'proposition', 70)
) as v(critere, valeur, seul, motif, application, ordre)
where not exists (select 1 from public.banque_regles_justificatif);

-- ── RLS + policy restrictive collaborateurs, AUCUNE policy permissive ───────
do $do$
declare
  t text;
  tables constant text[] := array['banque_regles_justificatif', 'banque_justificatif_decisions'];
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
