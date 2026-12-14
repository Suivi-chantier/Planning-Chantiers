-- ============================================================================
-- Quotidien immobilier — tâche 16 du projet portail-client-invest : brouillons
-- d'articles rédigés par l'IA, prêts chaque jour ouvré avant 7 h (heure de
-- Paris), et file de validation dans la page « Actualités immobilières ».
-- Projet : docs/projets/portail-client-invest.md ; règles : skill
-- .claude/skills/quotidien-immobilier/SKILL.md.
--
-- QUI FAIT QUOI
--   - Choix de la matière, prompt, contrôle de la réponse, mise en forme de
--     l'e-mail et règles de validation : module pur
--     src/Invest/quotidien/quotidienBrouillons.mjs.
--   - Appel au modèle, écriture des brouillons, e-mail du matin (à la SEULE
--     adresse Profero de Matthieu) : job du dispatcher Vercel
--     /api/cron-dispatcher?job=quotidien_brouillons
--     (api/_cron/cron-quotidien-brouillons.js), clé serveur service_role.
--   - Cette migration : 2 tables, 1 fonction de validation, 1 créneau.
--
-- CHANGEMENT (2 tables, 2 index, 1 fonction SECURITY DEFINER, 1 tâche
-- planifiée ; AUCUNE donnée existante modifiée)
--   1. public.invest_quotidien_redactions — un passage de rédaction (une ligne
--      par exécution) : résumé (sujets rédigés, échecs avec motif, sources non
--      lues) et sort de l'e-mail du matin (envoye / echec / non_envoye + motif).
--   2. public.invest_quotidien_articles — les brouillons. Un par sujet et par
--      édition (unicité edition × sujet : une relance à la main ne refait pas
--      un brouillon déjà écrit). Sujets : les 6 rubriques + recap_week_end
--      (lundi). Contraintes qui font foi, même pour le serveur :
--        - valideur_requis est CALCULÉ des rubriques (règle la plus stricte) :
--          lois / fiscalite / jurisprudence → 'matthieu', sinon 'conseiller' ;
--        - un article décidé porte qui et quand ; un refus porte un motif ;
--        - un article 'matthieu' n'est VALIDÉ que par
--          matthieu.fumoleau@groupe-profero.com ;
--        - la mention « Information générale, ne constitue pas un conseil
--          personnalisé. » est obligatoire et exacte ;
--        - au moins une source.
--      Rien n'est publié : aucune vue ni fonction n'ouvre ces tables au portail
--      client ou au site (tâches 17 et 17b, plus tard, articles validés seuls).
--   RLS des deux tables : policy RESTRICTIVE profero_collaborateurs_seulement ;
--   lecture pour les collaborateurs Invest ayant la page « actualites » ;
--   AUCUNE écriture directe pour authenticated ni anon (aucun grant insert /
--   update / delete) : le serveur (service_role) écrit les brouillons, et la
--   décision passe UNIQUEMENT par la fonction ci-dessous.
--   3. public.invest_quotidien_decider_article(p_article, p_decision, p_motif)
--      — SECURITY DEFINER (MODIFICATION DES DROITS : accord de Matthieu
--      requis avant application). Seule porte d'écriture des utilisateurs :
--      valider ou refuser UN brouillon. Contrôles, dans l'ordre :
--        - appelant collaborateur actif (est_collaborateur_actif) ;
--        - décision 'valide' ou 'refuse' ; motif obligatoire pour un refus ;
--        - article existant et encore 'brouillon' (verrou de ligne) ;
--        - Matthieu (adresse ci-dessus) : peut tout décider ;
--        - sinon : article 'conseiller' seulement, page « actualites »
--          (invest_peut_voir) et rôle Invest parmi conseiller, commercial,
--          direction, admin, super_admin. Un article de loi, de fiscalité ou
--          de jurisprudence est REFUSÉ à tout autre que Matthieu.
--      Ne modifie QUE statut, decide_par_email, decide_le, motif_refus de la
--      ligne visée. N'écrit jamais dans invest_dossier_etapes. Exécutable par
--      authenticated seulement (révoquée pour public et anon).
--   4. Tâche planifiée pg_cron « quotidien_brouillons » : du LUNDI au VENDREDI
--      à 6 h 45, heure de Paris (après la collecte de 6 h 15, brouillons prêts
--      à 7 h), été comme hiver (planifiée à 4 h 45 et 5 h 45 UTC, ne fait rien
--      si l'heure de Paris n'est pas 6 h). Appelle
--      /api/cron-dispatcher?job=quotidien_brouillons avec la clé du Vault
--      (« cron_secret », même mécanisme que quotidien_collecte).
--
-- Retour arrière : sql/202612_quotidien_brouillons_rollback.sql
-- ============================================================================

-- 1. Passages de rédaction ---------------------------------------------------------------------------
create table public.invest_quotidien_redactions (
  id           uuid primary key default gen_random_uuid(),
  edition      date not null,
  declencheur  text not null default 'planifie',
  statut       text not null default 'en_cours',
  debut_le     timestamptz not null default now(),
  fin_le       timestamptz,
  resume       jsonb not null default '{}'::jsonb,
  email_statut text,
  email_motif  text,
  constraint invest_quotidien_redactions_declencheur check (declencheur in ('planifie', 'manuel')),
  constraint invest_quotidien_redactions_statut check (statut in ('en_cours', 'termine')),
  constraint invest_quotidien_redactions_fin check ((statut = 'termine') = (fin_le is not null)),
  constraint invest_quotidien_redactions_resume_objet check (jsonb_typeof(resume) = 'object'),
  constraint invest_quotidien_redactions_email check (email_statut is null or email_statut in ('envoye', 'echec', 'non_envoye')),
  constraint invest_quotidien_redactions_email_motif check (coalesce(email_statut, 'envoye') = 'envoye' or length(btrim(coalesce(email_motif, ''))) > 0),
  constraint invest_quotidien_redactions_longueurs check (length(coalesce(email_motif, '')) <= 500)
);
create index invest_quotidien_redactions_debut_idx on public.invest_quotidien_redactions (debut_le desc);

-- 2. Brouillons d'articles ---------------------------------------------------------------------------
create table public.invest_quotidien_articles (
  id               uuid primary key default gen_random_uuid(),
  redaction_id     uuid references public.invest_quotidien_redactions(id) on delete set null,
  edition          date not null,
  sujet            text not null,
  rubriques        text[] not null,
  valideur_requis  text not null,
  titre            text not null,
  chapo            text not null,
  corps            text not null,
  impact           text not null,
  mention          text not null default 'Information générale, ne constitue pas un conseil personnalisé.',
  sources          jsonb not null,
  element_ids      uuid[] not null default '{}',
  alertes          jsonb not null default '{}'::jsonb,
  statut           text not null default 'brouillon',
  decide_par_email text,
  decide_le        timestamptz,
  motif_refus      text,
  cree_le          timestamptz not null default now(),
  constraint invest_quotidien_articles_un_par_sujet unique (edition, sujet),
  constraint invest_quotidien_articles_sujet check (sujet in ('taux', 'conditions_bancaires', 'lois', 'fiscalite', 'jurisprudence', 'marche', 'recap_week_end')),
  constraint invest_quotidien_articles_rubriques check (cardinality(rubriques) > 0
    and rubriques <@ array['taux', 'conditions_bancaires', 'lois', 'fiscalite', 'jurisprudence', 'marche']::text[]),
  -- Règle la plus stricte, calculée des rubriques : personne (pas même le serveur) ne peut la baisser.
  constraint invest_quotidien_articles_valideur check (valideur_requis = case
    when rubriques && array['lois', 'fiscalite', 'jurisprudence']::text[] then 'matthieu' else 'conseiller' end),
  constraint invest_quotidien_articles_textes check (length(btrim(titre)) between 1 and 160 and position('!' in titre) = 0
    and length(btrim(chapo)) between 1 and 800 and length(btrim(corps)) between 1 and 6000 and length(btrim(impact)) between 1 and 2000),
  constraint invest_quotidien_articles_mention check (mention = 'Information générale, ne constitue pas un conseil personnalisé.'),
  constraint invest_quotidien_articles_sources check (jsonb_typeof(sources) = 'array' and jsonb_array_length(sources) between 1 and 8),
  constraint invest_quotidien_articles_alertes check (jsonb_typeof(alertes) = 'object'),
  constraint invest_quotidien_articles_statut check (statut in ('brouillon', 'valide', 'refuse')),
  constraint invest_quotidien_articles_decision check ((statut = 'brouillon') = (decide_le is null and decide_par_email is null)),
  constraint invest_quotidien_articles_refus check ((statut = 'refuse') = (length(btrim(coalesce(motif_refus, ''))) > 0) and length(coalesce(motif_refus, '')) <= 500),
  -- Loi, fiscalité, jurisprudence : validé par Matthieu, et par lui seul.
  constraint invest_quotidien_articles_validation_matthieu check (not (statut = 'valide' and valideur_requis = 'matthieu')
    or decide_par_email = 'matthieu.fumoleau@groupe-profero.com')
);
create index invest_quotidien_articles_file_idx on public.invest_quotidien_articles (statut, edition desc);

comment on table public.invest_quotidien_redactions is
  'Quotidien immobilier (tâche 16) : un passage de rédaction des brouillons par l''IA, avec le sort de l''e-mail du matin (adresse Profero de Matthieu seulement). Écrit seulement par le dispatcher (service_role).';
comment on table public.invest_quotidien_articles is
  'Quotidien immobilier (tâche 16) : brouillons d''articles rédigés par l''IA à partir des sources officielles et des indicateurs INSEE (jamais la presse ni les taux de référence). Décision seulement par invest_quotidien_decider_article ; loi, fiscalité, jurisprudence validées par Matthieu seul. Jamais montrés aux clients tant qu''ils ne sont pas validés.';

-- RLS : collaborateurs seulement, lecture Invest (page « actualites »), aucune écriture directe des utilisateurs
alter table public.invest_quotidien_redactions enable row level security;
create policy profero_collaborateurs_seulement on public.invest_quotidien_redactions
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
create policy invest_quotidien_redactions_lecture on public.invest_quotidien_redactions for select to authenticated
  using ((select public.invest_peut_voir('actualites')));
revoke all on public.invest_quotidien_redactions from public, anon, authenticated;
grant select on public.invest_quotidien_redactions to authenticated;
grant select, insert, update on public.invest_quotidien_redactions to service_role;

alter table public.invest_quotidien_articles enable row level security;
create policy profero_collaborateurs_seulement on public.invest_quotidien_articles
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
create policy invest_quotidien_articles_lecture on public.invest_quotidien_articles for select to authenticated
  using ((select public.invest_peut_voir('actualites')));
revoke all on public.invest_quotidien_articles from public, anon, authenticated;
grant select on public.invest_quotidien_articles to authenticated;
grant select, insert, update on public.invest_quotidien_articles to service_role;

-- 3. Décision sur un brouillon (seule écriture des utilisateurs) -------------------------------------
create or replace function public.invest_quotidien_decider_article(p_article uuid, p_decision text, p_motif text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_article  public.invest_quotidien_articles%rowtype;
  v_email    text := lower(btrim(coalesce(auth.email(), '')));
  v_role     text;
  v_matthieu boolean;
begin
  if not coalesce(public.est_collaborateur_actif(), false) then
    raise exception 'Décision refusée : réservé aux collaborateurs actifs.' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('valide', 'refuse') then
    raise exception 'Décision inconnue (valide ou refuse attendu).' using errcode = '22023';
  end if;
  if p_decision = 'refuse' and length(btrim(coalesce(p_motif, ''))) = 0 then
    raise exception 'Un refus demande un motif.' using errcode = '22023';
  end if;

  select * into v_article from public.invest_quotidien_articles where id = p_article for update;
  if not found then
    raise exception 'Article introuvable.' using errcode = 'P0002';
  end if;
  if v_article.statut <> 'brouillon' then
    raise exception 'Article déjà décidé.' using errcode = '55000';
  end if;

  v_matthieu := v_email = 'matthieu.fumoleau@groupe-profero.com';
  if not v_matthieu then
    if v_article.valideur_requis <> 'conseiller' then
      raise exception 'Seul Matthieu peut valider un article de loi, de fiscalité ou de jurisprudence.' using errcode = '42501';
    end if;
    if not coalesce(public.invest_peut_voir('actualites'), false) then
      raise exception 'Décision refusée : pas d''accès aux actualités immobilières.' using errcode = '42501';
    end if;
    v_role := lower(replace(coalesce(public.invest_role_courant(), ''), ' ', '_'));
    if v_role not in ('conseiller', 'commercial', 'direction', 'admin', 'super_admin') then
      raise exception 'Décision refusée : rôle non autorisé à valider le quotidien.' using errcode = '42501';
    end if;
  end if;

  update public.invest_quotidien_articles
     set statut = p_decision,
         decide_par_email = v_email,
         decide_le = now(),
         motif_refus = case when p_decision = 'refuse' then left(btrim(p_motif), 500) else null end
   where id = p_article;
  return p_decision;
end;
$$;

comment on function public.invest_quotidien_decider_article(uuid, text, text) is
  'Quotidien immobilier (tâche 16) : valider ou refuser un brouillon. Loi, fiscalité, jurisprudence : Matthieu seul ; taux, conditions bancaires, marché : Matthieu ou un collaborateur Invest (conseiller, commercial, direction, admin) ayant la page Actualités. Seule porte d''écriture des utilisateurs sur invest_quotidien_articles.';
revoke all on function public.invest_quotidien_decider_article(uuid, text, text) from public, anon;
grant execute on function public.invest_quotidien_decider_article(uuid, text, text) to authenticated;

-- 4. Créneau : du lundi au vendredi à 6 h 45, heure de Paris --------------------------------------
-- 4h45 UTC = 6h45 en été ; 5h45 UTC = 6h45 en hiver.
select cron.unschedule(jobname) from cron.job where jobname = 'quotidien_brouillons';
select cron.schedule(
  'quotidien_brouillons',
  '45 4,5 * * 1-5',
  $cmd$
do $do$
declare v_secret text;
begin
  if extract(hour from (now() at time zone 'Europe/Paris')) <> 6 then
    return; -- passage de l'autre saison : rien à faire
  end if;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret';
  if coalesce(v_secret, '') = '' then
    raise exception 'quotidien_brouillons : secret cron_secret absent du Vault, aucun appel envoyé';
  end if;
  perform net.http_get(
    url := 'https://planning-chantiers.vercel.app/api/cron-dispatcher?job=quotidien_brouillons',
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 120000
  );
end
$do$;
$cmd$
);
