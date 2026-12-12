-- ============================================================================
-- Tableau d'avancement des situations, tâche 3a (12/12/2026) — tables des
-- situations. Fichier projet : docs/projets/tableau-avancement-situations.md.
-- Module de calcul alimenté / figé : src/Renovation/situationAvancement.mjs.
--
-- Migration PUREMENT ADDITIVE : sept tables neuves, leurs index et
-- contraintes, RLS activée et UNE SEULE policy par table, la policy RESTRICTIVE
-- profero_collaborateurs_seulement (invariant « réservé aux collaborateurs »).
-- Aucune autre policy : sans policy permissive, seul le service_role lit et
-- écrit ces tables. L'ouverture au bureau est la tâche 3a-bis (arrêt
-- obligatoire, décision de François). Aucune table existante modifiée, aucune
-- donnée lue, écrite ni supprimée, aucune fonction, aucun trigger.
--
-- ─── Schéma ──────────────────────────────────────────────────────────────────
-- 1. situations_avancement — une VERSION de situation à une date (le 15 ou le
--    dernier jour du mois).
--      statut 'brouillon' : conteneur des valeurs forcées, lignes manuelles et
--        commentaire ; les chiffres sont recalculés à chaque ouverture, rien
--        n'est figé. Au plus UN brouillon par date.
--      statut 'validee' : valeurs figées (tables 2 et 3), valide_le / valide_par
--        obligatoires, total à provisionner figé.
--      Version corrigée : nouvelle ligne, version + 1, corrige_situation_id =
--        version corrigée ; à sa validation, l'ancienne reçoit
--        remplacee_par_id (dans cet ordre, même transaction). L'ancienne reste
--        lisible. Version « courante » d'une date = validée et non remplacée :
--        AU PLUS UNE par date (index unique partiel). C'est elle qui sert de
--        colonne D à la situation suivante (situation_precedente_id garde
--        laquelle a servi).
-- 2. situations_avancement_lignes — lignes figées d'une situation validée :
--    lignes de devis (« devis:<progbat_quote_id> »), de chantier sans devis
--    (« chantier:<id> »), lignes manuelles (« manuelle:<uuid> »), sous-totaux
--    et totaux, par bloc (en_cours, litiges, finis), avec l'ordre d'affichage
--    et les libellés A / B, pour réafficher à l'identique sans recalcul.
-- 3. situations_avancement_valeurs — une case figée (ligne × colonne A..R) :
--    { valeur, etat, code, motif, source } de la sortie du module, plus
--    « forcée » et son motif. Une case inconnue ou sans objet ne peut PAS
--    porter de chiffre (contrainte) : une impossibilité reste visible.
-- 4. situations_avancement_forcages — valeurs forcées à la main sur une
--    version (brouillon en préparation) : clé de ligne, colonne, valeur, motif
--    OBLIGATOIRE non vide, auteur, date. Une seule par case.
-- 5. situations_avancement_lignes_manuelles — chantiers hors application
--    (litige ancien, chantier jamais créé) : opération ou bloc, champs A..R
--    saisis (vide = inconnu, jamais 0 par défaut), en litige oui / non.
-- 6. situations_avancement_bases — bases recalées (mécanisme générique
--    « base + points gagnés », Briollay au départ) : clé de ligne OU devis
--    ProGBat OU chantier (exactement un), date de base, avancement, % facturé,
--    % acompte (fractions), libellé (ex. « Base intervenante »), source.
--    Une ligne dont l'avancement est vide = base ATTENDUE, pas encore reprise :
--    elle alimente l'entrée baseRequise du module ; une ligne remplie alimente
--    basesRecalees. Une base par clé.
-- 7. chantiers_litiges — marquage « chantier en litige » par période (du / au,
--    motif obligatoire). Table dédiée plutôt qu'une colonne sur chantiers :
--    c'est le plus additif (la table chantiers, lue et recopiée par de
--    nombreux écrans et synchronisations, n'est pas touchée), et la période
--    permet de savoir si un chantier était en litige À LA DATE d'une
--    situation passée. Au plus un litige ouvert (au vide) par chantier.
--
-- ─── Suppressions (ON DELETE) ────────────────────────────────────────────────
-- - Valeurs figées → lignes figées → situation : RESTRICT. Supprimer une
--   situation validée (qui a toujours des lignes figées) est REFUSÉ tant que
--   ses valeurs et lignes n'ont pas été supprimées une à une, délibérément :
--   aucune cascade ne peut effacer de l'historique.
-- - Liens entre versions (corrige, remplacée par, précédente) : RESTRICT, une
--   version qui sert de référence à une autre ne disparaît pas.
-- - Valeurs forcées et lignes manuelles → situation : CASCADE. Elles
--   appartiennent à la version en préparation ; supprimer un brouillon les
--   emporte. Pour une version validée, la suppression est de toute façon
--   bloquée par ses lignes figées (RESTRICT ci-dessus), et la valeur figée
--   garde elle-même « forcée » et le motif.
-- - Aucune clé étrangère vers les tables vivantes (chantiers, operations,
--   progbat_devis) : l'historique garde des COPIES (id, nom) et ne doit ni
--   bloquer ni suivre la suppression d'un chantier.
--
-- Conventions : pourcentages en FRACTIONS (0,74 = 74 %), montants en euros HT,
-- auteurs = adresse e-mail (comme avancement_journal.auteur), dates de
-- situation = fin de journée.
-- Appliquée le 12/12/2026 (version 20261212074513), vérifiée avant (objets absents)
-- et après (enregistrée, RLS + policy sur les 7 tables, application qui répond).
-- Retour arrière : drop table des sept tables, dans l'ordre inverse.
-- ============================================================================

-- ─── 1. Situations (versions) ───────────────────────────────────────────────
create table public.situations_avancement (
  id                         uuid primary key default gen_random_uuid(),
  date_situation             date not null,
  version                    integer not null default 1 check (version >= 1),
  statut                     text not null default 'brouillon' check (statut in ('brouillon', 'validee')),
  corrige_situation_id       uuid references public.situations_avancement (id) on delete restrict,
  remplacee_par_id           uuid references public.situations_avancement (id) on delete restrict,
  situation_precedente_id    uuid references public.situations_avancement (id) on delete restrict,
  valide_le                  timestamptz,
  valide_par                 text,
  total_a_provisionner       numeric,
  total_a_provisionner_etat  text check (total_a_provisionner_etat in ('connue', 'inconnue', 'non_applicable', 'partielle')),
  commentaire                text,
  cree_le                    timestamptz not null default now(),
  cree_par                   text,
  modifie_le                 timestamptz not null default now(),
  -- le 15 ou le dernier jour du mois
  constraint situations_avancement_date_check check (
    extract(day from date_situation) = 15
    or date_situation = (date_trunc('month', date_situation) + interval '1 month - 1 day')::date),
  constraint situations_avancement_version_unique unique (date_situation, version),
  -- une version 1 ne corrige rien ; une version suivante corrige une version
  constraint situations_avancement_correction_check check ((version = 1) = (corrige_situation_id is null)),
  constraint situations_avancement_pas_soi_meme check (
    corrige_situation_id is distinct from id and remplacee_par_id is distinct from id
    and situation_precedente_id is distinct from id),
  -- validée : date, auteur et état du total obligatoires
  constraint situations_avancement_validation_check check (
    statut <> 'validee' or (valide_le is not null and length(btrim(coalesce(valide_par, ''))) > 0
      and total_a_provisionner_etat is not null)),
  -- un total inconnu ou sans objet ne porte pas de chiffre
  constraint situations_avancement_total_check check (
    total_a_provisionner_etat is null
    or (total_a_provisionner_etat in ('connue', 'partielle')) = (total_a_provisionner is not null)),
  -- seule une version validée peut être remplacée
  constraint situations_avancement_remplacee_check check (remplacee_par_id is null or statut = 'validee')
);
comment on table public.situations_avancement is
  'Versions de situation d''avancement (15 / fin de mois) : brouillon recalculé ou validée figée ; version corrigée chaînée. Tableau d''avancement, tâche 3a.';
-- Au plus une version validée « courante » (non remplacée) par date.
create unique index situations_avancement_courante_unique
  on public.situations_avancement (date_situation) where statut = 'validee' and remplacee_par_id is null;
-- Au plus un brouillon par date.
create unique index situations_avancement_brouillon_unique
  on public.situations_avancement (date_situation) where statut = 'brouillon';
-- Une version n'est remplacée que par une seule autre.
create unique index situations_avancement_remplacee_unique
  on public.situations_avancement (remplacee_par_id) where remplacee_par_id is not null;

-- ─── 2. Lignes figées ───────────────────────────────────────────────────────
create table public.situations_avancement_lignes (
  id                uuid primary key default gen_random_uuid(),
  situation_id      uuid not null references public.situations_avancement (id) on delete restrict,
  bloc              text not null check (bloc in ('en_cours', 'litiges', 'finis')),
  nature            text not null check (nature in ('devis', 'chantier', 'manuelle', 'sous_total', 'total')),
  cle_ligne         text not null check (length(btrim(cle_ligne)) > 0),
  ordre             integer not null,
  groupe_cle        text,               -- « operation:<id> » / « chantier:<id> »
  groupe_nom        text,               -- nom de l'opération (ou du chantier isolé)
  chantier_id       text,               -- copie, sans clé étrangère
  chantier_nom      text,
  progbat_quote_id  bigint,             -- copie, sans clé étrangère
  avenant           boolean not null default false,
  devis_libelle     text,               -- libellé affiché en A
  libelle           text,               -- libellé affiché en B
  base_libelle      text,               -- « Base intervenante 30/11/2026 » si base recalée
  date_fin          date,               -- bloc « finis » : date du passage en terminé
  cree_le           timestamptz not null default now(),
  constraint situations_avancement_lignes_unique unique (situation_id, bloc, cle_ligne)
);
comment on table public.situations_avancement_lignes is
  'Lignes figées d''une situation validée (devis, chantier, manuelle, sous-totaux, totaux), pour réafficher à l''identique. Tableau d''avancement, tâche 3a.';

-- ─── 3. Valeurs figées (une case = ligne × colonne) ─────────────────────────
create table public.situations_avancement_valeurs (
  id             uuid primary key default gen_random_uuid(),
  ligne_id       uuid not null references public.situations_avancement_lignes (id) on delete restrict,
  colonne        text not null check (colonne in ('A','B','C','D','E','F','G','H','I','J','K','L','M','N','O','P','Q','R')),
  valeur         numeric,               -- colonnes C à R
  valeur_texte   text,                  -- colonnes A et B
  etat           text not null check (etat in ('connue', 'inconnue', 'non_applicable', 'partielle')),
  code           text,                  -- CODE_MOTIF du module (null si connue)
  motif          text,                  -- texte court de la case
  source         text,                  -- infobulle
  forcee         boolean not null default false,
  forcage_motif  text,
  cree_le        timestamptz not null default now(),
  constraint situations_avancement_valeurs_unique unique (ligne_id, colonne),
  -- A et B sont des textes, C à R des nombres
  constraint situations_avancement_valeurs_type_check check (
    case when colonne in ('A', 'B') then valeur is null else valeur_texte is null end),
  -- une case inconnue ou sans objet ne porte aucun chiffre ; une case connue en porte un
  constraint situations_avancement_valeurs_inconnue_sans_chiffre check (
    case when etat in ('inconnue', 'non_applicable') then valeur is null and valeur_texte is null
         else valeur is not null or valeur_texte is not null end),
  -- forcée : motif obligatoire non vide
  constraint situations_avancement_valeurs_forcee_check check (
    not forcee or length(btrim(coalesce(forcage_motif, ''))) > 0)
);
comment on table public.situations_avancement_valeurs is
  'Valeurs figées par case (ligne × colonne A..R) d''une situation validée : valeur, état, code, motif, source, forcée. Tableau d''avancement, tâche 3a.';

-- ─── 4. Valeurs forcées ─────────────────────────────────────────────────────
create table public.situations_avancement_forcages (
  id            uuid primary key default gen_random_uuid(),
  situation_id  uuid not null references public.situations_avancement (id) on delete cascade,
  cle_ligne     text not null check (length(btrim(cle_ligne)) > 0),
  colonne       text not null check (colonne in ('A','B','C','D','E','F','G','H','I','J','K','L','M','N','O','P','Q','R')),
  valeur        numeric,
  valeur_texte  text,
  motif         text not null check (length(btrim(motif)) > 0),
  auteur        text not null check (length(btrim(auteur)) > 0),
  cree_le       timestamptz not null default now(),
  constraint situations_avancement_forcages_unique unique (situation_id, cle_ligne, colonne),
  -- une valeur forcée est une valeur : texte pour A / B, nombre pour C à R
  constraint situations_avancement_forcages_type_check check (
    case when colonne in ('A', 'B') then valeur is null and length(btrim(coalesce(valeur_texte, ''))) > 0
         else valeur is not null and valeur_texte is null end)
);
comment on table public.situations_avancement_forcages is
  'Valeurs forcées à la main sur une version de situation, motif obligatoire non vide. Tableau d''avancement, tâche 3a.';

-- ─── 5. Lignes manuelles (chantiers hors application) ───────────────────────
create table public.situations_avancement_lignes_manuelles (
  id                                 uuid primary key default gen_random_uuid(),
  situation_id                       uuid not null references public.situations_avancement (id) on delete cascade,
  operation_id                       text,      -- opération de rattachement (copie, sans clé étrangère)
  groupe_libelle                     text,      -- bloc affiché si pas d'opération
  litige                             boolean not null default false,
  ordre                              integer not null default 0,
  col_a_devis                        text,
  col_b_nom_chantier                 text not null check (length(btrim(col_b_nom_chantier)) > 0),
  col_c_montant_ht                   numeric,
  col_d_avancement_precedent         numeric,
  col_e_avancement                   numeric,
  col_f_total_ht_avancement          numeric,
  col_g_pct_avancement_reel          numeric,
  col_h_pct_avancement_mensuel       numeric,
  col_i_total_ht_avancement_mensuel  numeric,
  col_j_pct_avancement_reel_mensuel  numeric,
  col_k_heures_reelles               numeric,
  col_l_heures_prevues               numeric,
  col_m_heures_prevues_avant_modif   numeric,
  col_n_ratio_heures                 numeric,
  col_o_pct_facture                  numeric,
  col_p_pct_a_provisionner           numeric,
  col_q_ca_ht_a_provisionner         numeric,
  col_r_pct_acompte                  numeric,
  commentaire                        text,
  auteur                             text not null check (length(btrim(auteur)) > 0),
  cree_le                            timestamptz not null default now(),
  modifie_le                         timestamptz not null default now()
);
comment on table public.situations_avancement_lignes_manuelles is
  'Lignes saisies à la main (chantier hors application), champs A..R, vide = inconnu. Clé de ligne : manuelle:<id>. Tableau d''avancement, tâche 3a.';
create index situations_avancement_lignes_manuelles_situation_idx
  on public.situations_avancement_lignes_manuelles (situation_id);

-- ─── 6. Bases recalées ──────────────────────────────────────────────────────
create table public.situations_avancement_bases (
  id                uuid primary key default gen_random_uuid(),
  cle_ligne         text check (cle_ligne is null or length(btrim(cle_ligne)) > 0),
  progbat_quote_id  bigint,             -- copie, sans clé étrangère
  chantier_id       text,               -- copie, sans clé étrangère
  date_base         date not null,
  avancement        numeric check (avancement is null or (avancement >= 0 and avancement <= 1)),
  pct_facture       numeric check (pct_facture is null or pct_facture >= 0),
  pct_acompte       numeric check (pct_acompte is null or pct_acompte >= 0),
  libelle           text,               -- « Base intervenante »
  source            text,               -- d'où viennent les chiffres (classeur, feuille, case)
  auteur            text,
  cree_le           timestamptz not null default now(),
  modifie_le        timestamptz not null default now(),
  -- exactement une clé : ligne, devis ou chantier
  constraint situations_avancement_bases_cle_check check (num_nonnulls(cle_ligne, progbat_quote_id, chantier_id) = 1)
);
comment on table public.situations_avancement_bases is
  'Bases recalées (base à une date + points gagnés ensuite) ; avancement vide = base attendue, pas encore reprise. Tableau d''avancement, tâche 3a.';
-- Une base par ligne, quelle que soit la façon de la désigner.
create unique index situations_avancement_bases_cle_unique on public.situations_avancement_bases (
  (coalesce(cle_ligne, 'devis:' || progbat_quote_id::text, 'chantier:' || chantier_id)));

-- ─── 7. Chantiers en litige ─────────────────────────────────────────────────
create table public.chantiers_litiges (
  id           uuid primary key default gen_random_uuid(),
  chantier_id  text not null check (length(btrim(chantier_id)) > 0),  -- sans clé étrangère
  du           date not null,
  au           date,                    -- vide : litige en cours
  motif        text not null check (length(btrim(motif)) > 0),
  auteur       text not null check (length(btrim(auteur)) > 0),
  cree_le      timestamptz not null default now(),
  modifie_le   timestamptz not null default now(),
  constraint chantiers_litiges_periode_check check (au is null or au >= du)
);
comment on table public.chantiers_litiges is
  'Chantiers en litige par période (bloc litiges du tableau d''avancement, hors total à provisionner). Tableau d''avancement, tâche 3a.';
create unique index chantiers_litiges_ouvert_unique on public.chantiers_litiges (chantier_id) where au is null;
create index chantiers_litiges_chantier_idx on public.chantiers_litiges (chantier_id);

-- ─── 8. Réservé aux collaborateurs (seule policy de chaque table) ───────────
alter table public.situations_avancement enable row level security;
create policy profero_collaborateurs_seulement on public.situations_avancement
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));

alter table public.situations_avancement_lignes enable row level security;
create policy profero_collaborateurs_seulement on public.situations_avancement_lignes
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));

alter table public.situations_avancement_valeurs enable row level security;
create policy profero_collaborateurs_seulement on public.situations_avancement_valeurs
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));

alter table public.situations_avancement_forcages enable row level security;
create policy profero_collaborateurs_seulement on public.situations_avancement_forcages
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));

alter table public.situations_avancement_lignes_manuelles enable row level security;
create policy profero_collaborateurs_seulement on public.situations_avancement_lignes_manuelles
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));

alter table public.situations_avancement_bases enable row level security;
create policy profero_collaborateurs_seulement on public.situations_avancement_bases
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));

alter table public.chantiers_litiges enable row level security;
create policy profero_collaborateurs_seulement on public.chantiers_litiges
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
