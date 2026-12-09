-- Relevés d'heures (docs/projets/releves-heures.md, tâche 2) — lecture des
-- NOMS des ouvriers par la comptable. Accord de François du 09/12/2026
-- (« Ouvrir à la comptable la lecture des noms des ouvriers »).
--
-- La policy `utilisateurs_select` ne laisse lire que sa propre ligne (ou tout,
-- pour un admin). Plutôt que d'élargir cette policy (qui ouvrirait e-mails,
-- branches, etc.), on crée UNE fonction de lecture, la plus étroite possible :
--   - renvoie seulement id, nom, prenom_planning, role des utilisateurs de
--     rôle « ouvrier » ;
--   - répond seulement à un collaborateur actif (est_collaborateur_actif(),
--     même condition que la policy profero_collaborateurs_seulement) dont le
--     rôle est admin ou comptable ; à tout autre appelant : zéro ligne ;
--   - SECURITY DEFINER (nécessaire pour passer outre utilisateurs_select),
--     search_path vide, STABLE, lecture seule : aucune écriture, aucun accès à
--     invest_dossier_etapes ;
--   - exécutable par authenticated seulement (ni anon ni public).
-- Purement additive : aucune table, aucune policy modifiée.

create function public.noms_ouvriers_releves()
returns table (id uuid, nom text, prenom_planning text, role text)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, u.nom, u.prenom_planning, u.role
  from public.utilisateurs u
  where u.role = 'ouvrier'
    and public.est_collaborateur_actif()
    and public.mon_role() in ('admin', 'comptable')
  order by u.nom;
$$;

comment on function public.noms_ouvriers_releves() is
  'Relevés d''heures : noms des ouvriers (id, nom, prénom planning, rôle) pour admin et comptable actifs ; rien pour les autres. Lecture seule. Accord de François du 09/12/2026.';

revoke all on function public.noms_ouvriers_releves() from public, anon;
grant execute on function public.noms_ouvriers_releves() to authenticated;
