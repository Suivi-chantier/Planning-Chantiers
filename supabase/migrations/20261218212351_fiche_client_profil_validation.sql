-- Projet fiche-client-salesforce, tâche 7 — onglet « Profil » de la fiche client (saisie conseiller).
-- Migration PUREMENT ADDITIVE : quatre colonnes facultatives sur la fiche client (invest_clients).
--   - profil_valide_le       : date et heure de la validation du profil investisseur par le conseiller ;
--   - profil_valide_par_id   : conseiller qui a validé (utilisateurs.id) ;
--   - profil_valide_contenu  : le profil tel qu'il a été validé (valeurs affichées), pour signaler
--                              « modifié depuis la validation » quel que soit l'écran qui a modifié une valeur ;
--   - profil_sources         : qui a saisi chaque champ du profil (conseiller aujourd'hui ; client à partir du
--                              questionnaire du portail, tâche 8), avec la date. Vide = saisie antérieure non tracée.
-- Les valeurs du profil (budget, apport, capacité d'emprunt, objectifs) restent dans strategie_data : l'en-tête
-- et le Profil lisent et écrivent le MÊME champ. Aucune reprise de données. Aucune policy modifiée : celles de la
-- table (invest_clients_membres et profero_collaborateurs_seulement) couvrent déjà les nouvelles colonnes.
-- Les vues portail_client et portail_recherche listent leurs colonnes une à une : le client ne voit rien de nouveau.
alter table public.invest_clients add column if not exists profil_valide_le timestamptz;
alter table public.invest_clients add column if not exists profil_valide_par_id uuid;
alter table public.invest_clients add column if not exists profil_valide_contenu jsonb;
alter table public.invest_clients add column if not exists profil_sources jsonb;
comment on column public.invest_clients.profil_valide_le is
  'Profil investisseur validé par le conseiller le (fiche client, onglet Profil). Vide = jamais validé.';
comment on column public.invest_clients.profil_valide_par_id is
  'Conseiller (utilisateurs.id) qui a validé le profil investisseur.';
comment on column public.invest_clients.profil_valide_contenu is
  'Profil investisseur tel que validé (valeurs affichées par champ) : sert à signaler une modification depuis la validation.';
comment on column public.invest_clients.profil_sources is
  'Source de chaque champ du profil : { champ: { source: conseiller|client, le, par_id } }. Vide = saisie antérieure non tracée.';
