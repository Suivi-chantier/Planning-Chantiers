// src/Invest/crm/pretPortailChargement.js — UNE seule lecture des données « Prêt pour le portail »
// (projet lancement-portail-client, tâches 1 et 2).
//
// La pastille de la fiche client (PretPortailClient.jsx, un client) et le tableau « Préparation du lancement »
// (PreparationLancement.jsx, tous les clients) appellent cette fonction, puis pretPortailListe() : même lecture,
// même module, même explication. Aucune écriture, aucun e-mail.
//
// Lectures (colonnes nommées une par une) :
//   - invest_clients, invest_dossiers, invest_dossier_etapes (étapes de dossier seulement), utilisateurs :
//     indispensables — une erreur rend tout le calcul impossible (erreur affichée, jamais « aucun client ») ;
//   - invest_propositions : en erreur, le point « biens » est « non vérifiable » ;
//   - invest_structuration_patrimoniale + droit invest_peut_voir('structuration') : sans ce droit, la base renvoie
//     une liste vide qu'on ne doit pas prendre pour « aucune pièce demandée » → « non vérifiable » ;
//     étude retenue : la plus récente par date de création, comme la liste lue par l'espace client
//     (fonction portail_pieces_demandees) ;
//   - invest_conseiller_cartes : lisible par un administrateur seulement ; pour un autre rôle, le point
//     « carte du conseiller » est « non vérifiable », jamais « carte vide ».
import { peutLireCarteConseiller } from "../opportunites/supports/carteConseiller.js";

/** Lecture Supabase → { data, error } même si la promesse échoue. */
const lire = (requete) => Promise.resolve(requete).then((r) => r, (e) => ({ data: null, error: { message: e?.message || "lecture impossible" } }));

export const COLONNES_PRET = Object.freeze({
  clients: "id,nom,prenom,email,conseiller,budget,strategie_data",
  dossiers: "id,client_id,statut,conseiller_id,portail_visible,date_ouverture",
  etapes: "dossier_id,operation_id,etape,statut,prochaine_action,echeance,date_debut",
  utilisateurs: "id,nom,actif",
  propositions: "id,client_id,statut,montrer_client,motif_ecart",
  structurations: "id,client_id,donnees,created_at",
  cartes: "utilisateur_id,photo,telephone_pro,whatsapp,lien_rdv",
});

/**
 * @param p.supabase  client Supabase
 * @param p.clientId  un client (pastille) ou null (tous les clients : tableau)
 * @param p.role      rôle de l'utilisateur connecté (lecture de la carte du conseiller)
 * @returns { erreur: string|null, entrees: { clients, dossiers, etapes, propositions, structurations, utilisateurs, cartes, lectures } | null }
 *          `entrees` se passe tel quel à pretPortailListe() (avec la date du jour).
 */
export async function chargerPretPortail({ supabase, clientId = null, role = null }) {
  const un = (q) => (clientId ? q.eq("client_id", clientId) : q);
  const [rc, rd, ru, rp, rs, rv] = await Promise.all([
    lire(clientId ? supabase.from("invest_clients").select(COLONNES_PRET.clients).eq("id", clientId) : supabase.from("invest_clients").select(COLONNES_PRET.clients).limit(10000)),
    lire(un(supabase.from("invest_dossiers").select(COLONNES_PRET.dossiers)).limit(10000)),
    lire(supabase.from("utilisateurs").select(COLONNES_PRET.utilisateurs)),
    lire(un(supabase.from("invest_propositions").select(COLONNES_PRET.propositions)).limit(10000)),
    lire(un(supabase.from("invest_structuration_patrimoniale").select(COLONNES_PRET.structurations)).order("created_at", { ascending: false }).limit(10000)),
    lire(supabase.rpc("invest_peut_voir", { page: "structuration" })),
  ]);
  const dossiers = rd.data || [];
  const enCours = dossiers.filter((d) => ["ouvert", "actif", "suspendu"].includes(d.statut));
  const conseillers = [...new Set(enCours.map((d) => d.conseiller_id).filter(Boolean))];
  const lireCarte = peutLireCarteConseiller(role);
  const [re, rk] = await Promise.all([
    dossiers.length
      ? lire(supabase.from("invest_dossier_etapes").select(COLONNES_PRET.etapes).in("dossier_id", dossiers.map((d) => d.id)).is("operation_id", null).limit(10000))
      : Promise.resolve({ data: [], error: null }),
    lireCarte && conseillers.length
      ? lire(supabase.from("invest_conseiller_cartes").select(COLONNES_PRET.cartes).in("utilisateur_id", conseillers))
      : Promise.resolve({ data: [], error: null }),
  ]);
  const bloquantes = [["clients", rc], ["dossiers", rd], ["étapes", re], ["collaborateurs", ru]].filter(([, r]) => r.error);
  if (bloquantes.length) {
    return { erreur: bloquantes.map(([nom, r]) => `${nom} : ${r.error.message || "lecture impossible"}`).join(" · "), entrees: null };
  }
  return {
    erreur: null,
    entrees: {
      clients: rc.data || [], dossiers, etapes: re.data || [], utilisateurs: ru.data || [],
      propositions: rp.error ? null : (rp.data || []),
      structurations: rs.error ? [] : (rs.data || []),
      cartes: rk.error ? [] : (rk.data || []),
      lectures: { propositions: !rp.error, pieces: !rs.error && !rv.error && rv.data === true, carte: lireCarte && !rk.error },
    },
  };
}
