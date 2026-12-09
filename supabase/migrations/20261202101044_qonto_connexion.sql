-- ============================================================================
-- Banque connectée et toutes les factures — tâche 1 : rangement de la clé de
-- l'API Business Qonto, côté serveur.
--
-- CE QUE CE FICHIER CRÉE (rien d'autre)
--   - qonto_connexion : UNE seule ligne (id = 1) : l'identifiant Qonto
--     (login), la clé secrète, la date d'enregistrement et l'e-mail de
--     l'administrateur qui l'a collée ;
--   - la RLS et la policy RESTRICTIVE profero_collaborateurs_seulement (copie
--     exacte du modèle de 20261001150000_profero_collaborateurs_seulement.sql) ;
--   - le retrait explicite de tous les droits d'anon et d'authenticated.
--
-- QUI PEUT LIRE LA CLÉ : PERSONNE DEPUIS LE NAVIGATEUR.
--   Aucune policy permissive : même un administrateur connecté ne lit aucune
--   ligne avec la clé publique de l'application, et ses droits sur la table
--   sont retirés. Seule la fonction Edge qonto-connexion la lit et l'écrit,
--   avec la clé service role (qui contourne la RLS, côté serveur uniquement),
--   après avoir vérifié que l'appelant est un administrateur actif. Elle ne
--   renvoie jamais la clé : au plus ses 4 derniers caractères.
--
-- CE QU'IL NE MODIFIE PAS
--   Aucune table, colonne, policy, fonction ou donnée existante. Aucune
--   fonction, aucun déclencheur, aucun SECURITY DEFINER. Purement additif.
--
-- Retour arrière : sql/202612_qonto_connexion_rollback.sql
-- Vérification  : node scripts/verif-qonto-connexion.mjs (sur GitHub)
-- ============================================================================

create table if not exists public.qonto_connexion (
  id              smallint primary key default 1 check (id = 1),
  login           text not null check (char_length(btrim(login)) between 1 and 100),
  cle_secrete     text not null check (char_length(cle_secrete) between 8 and 200),
  enregistre_le   timestamptz not null default now(),
  enregistre_par  text check (enregistre_par is null or char_length(enregistre_par) <= 200)
);

-- ── RLS + policy restrictive collaborateurs, AUCUNE policy permissive ───────
do $do$
declare
  t text;
  tables constant text[] := array['qonto_connexion'];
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
