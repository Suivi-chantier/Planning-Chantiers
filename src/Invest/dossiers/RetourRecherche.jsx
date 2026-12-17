// src/Invest/dossiers/RetourRecherche.jsx — Geste « Le projet ne se fait pas → retour à la recherche »
// (projet issue-projet-client, tâche 2), ouvert depuis « Autres actions » d'une étape située après la Recherche.
//
// 1. Lit, à l'ouverture, les étapes, les tâches et les acquisitions du dossier (données fraîches).
// 2. Le conseiller choisit le motif (obligatoire ; « Autre » exige une précision) et le bien abandonné.
// 3. Récapitulatif, puis confirmation explicite.
// 4. Écritures préparées par retourRecherche.mjs (pur), exécutées UNE PAR UNE dans l'ordre :
//    étapes après la Recherche → « à venir », Recherche rouverte, tâches → « non concerné », bien abandonné, et en
//    dernier, si l'option « Reprendre la recherche plus tard, le … » est cochée (crm-frise-4-phases, tâche 3b),
//    le dossier décalé jusqu'à cette date (la Recherche rouverte prend alors cette date pour échéance).
//    Arrêt à la première écriture refusée : le message dit ce qui est fait et ce qui ne l'est pas, puis
//    l'appelant recharge. Rien n'est jamais supprimé.
import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "../../supabase";
import {
  MOTIFS_RETOUR_RECHERCHE, SANS_BIEN, LIBELLE_GESTE_RETOUR_RECHERCHE, LIBELLE_OPTION_PLUS_TARD, acquisitionsAbandonnables, nomAcquisition,
  preparerRetourRecherche, messageEchecRetourRecherche, messageReussiteRetourRecherche,
} from "./retourRecherche";

const TABLE_DE = {
  etape_a_venir: "invest_dossier_etapes",
  recherche: "invest_dossier_etapes",
  taches_non_concerne: "invest_mission_actions",
  acquisition_abandon: "invest_dossier_acquisitions",
  dossier_decale: "invest_dossiers",
};
const dateFr = (iso) => String(iso ?? "").slice(0, 10).split("-").reverse().join("/");
const lendemain = (iso) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const REFUS = "modification refusée (droits insuffisants ou ligne introuvable)";

/** Exécute UNE écriture préparée ; renvoie "" si elle est complète, sinon la raison. */
async function executer(e) {
  let requete = supabase.from(TABLE_DE[e.type]).update(e.patch);
  // Décalage : gardé par le statut lu à l'ouverture (le dossier a changé entre-temps = refus dit, rien écrit).
  if (e.type === "dossier_decale") requete = requete.eq("statut", e.statutLu);
  const { data, error } = await (e.ids ? requete.in("id", e.ids) : requete.eq("id", e.id)).select("id");
  if (error) return error.message;
  const attendu = e.ids ? e.ids.length : 1;
  const obtenu = data?.length ?? 0;
  if (obtenu < attendu) return attendu > 1 ? `${attendu - obtenu} sur ${attendu} : ${REFUS}` : REFUS;
  return "";
}

export default function RetourRecherche({ T, dossierId, monId = "", aujourdhui, onAnnuler, onTermine }) {
  const [lecture, setLecture] = useState({ chargement: true, erreur: "", lignes: [], taches: [], acquisitions: [], dossier: null });
  const [saisie, setSaisie] = useState({ motif: "", precision: "", acquisition_id: "", plusTard: false, dateReprise: "" });
  const [preparation, setPreparation] = useState(null); // { ecritures, recap } affiché avant confirmation
  const [erreurs, setErreurs] = useState([]);
  const [enCours, setEnCours] = useState(false);

  const charger = useCallback(async () => {
    setLecture((l) => ({ ...l, chargement: true, erreur: "" }));
    const [rE, rT, rA, rD] = await Promise.all([
      supabase.from("invest_dossier_etapes").select("*").eq("dossier_id", dossierId),
      supabase.from("invest_mission_actions").select("id,action_title,status,etape,dossier_id").eq("dossier_id", dossierId),
      supabase.from("invest_dossier_acquisitions").select("id,libelle,bien_id,offre_acceptee_le,compromis_signe_le,acte_signe_le,abandon_le,abandon_motif,created_at")
        .eq("dossier_id", dossierId).order("created_at", { ascending: true }),
      supabase.from("invest_dossiers").select("id,statut,date_reprise_prevue,motif_decalage,decale_le,statut_avant_decalage,repris_le").eq("id", dossierId).maybeSingle(),
    ]);
    const erreur = [rE.error && `étapes : ${rE.error.message}`, rT.error && `tâches : ${rT.error.message}`, rA.error && `acquisitions : ${rA.error.message}`,
      rD.error && `dossier : ${rD.error.message}`]
      .filter(Boolean).join(" · ");
    const acquisitions = rA.data || [];
    setLecture({ chargement: false, erreur, lignes: rE.data || [], taches: rT.data || [], acquisitions, dossier: rD.data || null });
    const possibles = acquisitionsAbandonnables(acquisitions);
    setSaisie((s) => ({ ...s, acquisition_id: possibles[0]?.id ?? SANS_BIEN }));
  }, [dossierId]);
  useEffect(() => { charger(); }, [charger]);

  const maj = (k, v) => { setSaisie((s) => ({ ...s, [k]: v })); setPreparation(null); };
  const possibles = acquisitionsAbandonnables(lecture.acquisitions);
  const autre = saisie.motif === "autre";
  const etiquette = (txt) => <div style={{ fontSize: 11, color: T.textMuted, fontWeight: 800 }}>{txt}</div>;

  const preparer = () => {
    const r = preparerRetourRecherche({
      lignes: lecture.lignes, taches: lecture.taches, acquisitions: lecture.acquisitions, saisie, dossier: lecture.dossier, monId,
      aujourdhui, maintenantIso: new Date().toISOString(),
    });
    setErreurs(r.erreurs);
    setPreparation(r.erreurs.length ? null : r);
  };

  const confirmer = async () => {
    if (!preparation) return;
    setEnCours(true); setErreurs([]);
    const { ecritures, recap } = preparation;
    for (let i = 0; i < ecritures.length; i += 1) {
      const raison = await executer(ecritures[i]);
      if (raison) {
        setEnCours(false); setPreparation(null);
        onTermine?.({ ok: false, message: messageEchecRetourRecherche(ecritures, i, raison) });
        return;
      }
    }
    setEnCours(false); setPreparation(null);
    onTermine?.({ ok: true, message: messageReussiteRetourRecherche(recap) });
  };

  const cadre = { border: "2px solid #dc2626", background: T.input, borderRadius: 12, padding: "10px 12px", minWidth: 0 };
  if (lecture.chargement) return <div data-retour-recherche="chargement" style={cadre}><div style={{ fontSize: 12.5, color: T.textMuted }}>Lecture du dossier…</div></div>;
  if (lecture.erreur) {
    return (
      <div data-retour-recherche="illisible" role="alert" style={cadre}>
        <div style={{ fontSize: 12.5, color: "#be123c", fontWeight: 700 }}>Lecture impossible ({lecture.erreur}) : le retour à la recherche ne peut pas être préparé.</div>
        <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
          <button className="inv-btn inv-btn-sm" onClick={charger}>Réessayer</button>
          <button className="inv-btn inv-btn-sm" onClick={onAnnuler}>Annuler</button>
        </div>
      </div>
    );
  }

  return (
    <div data-retour-recherche="formulaire" style={{ ...cadre, display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 7, overflowWrap: "anywhere" }}>
      <div style={{ fontSize: 10, color: T.textMuted, fontWeight: 900, textTransform: "uppercase", letterSpacing: .8 }}>{LIBELLE_GESTE_RETOUR_RECHERCHE}</div>
      <div style={{ fontSize: 12, color: T.text }}>
        Les étapes après la Recherche redeviennent « à venir », la Recherche est rouverte sans date. Rien n'est supprimé.
      </div>

      {etiquette("Pourquoi le projet ne se fait pas ? *")}
      <div role="radiogroup" aria-label="Pourquoi le projet ne se fait pas ?" style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 12.5, minWidth: 0 }}>
        {MOTIFS_RETOUR_RECHERCHE.map((m) => (
          <label key={m.cle} style={{ display: "flex", gap: 4, alignItems: "center" }}>
            <input type="radio" name={`retour-motif-${dossierId}`} checked={saisie.motif === m.cle} onChange={() => maj("motif", m.cle)} disabled={enCours} />
            {m.libelle}
          </label>
        ))}
      </div>
      {etiquette(autre ? "Précision *" : "Précision (facultative)")}
      <textarea className="inv-textarea" rows={2} value={saisie.precision} onChange={(e) => maj("precision", e.target.value)} disabled={enCours}
        placeholder={autre ? "Précisez le motif (obligatoire)" : "Précision (facultative)"} aria-label={autre ? "Précision du motif (obligatoire)" : "Précision du motif (facultative)"}
        style={{ width: "100%", boxSizing: "border-box", minWidth: 0 }} />

      {etiquette("Bien abandonné")}
      {possibles.length > 0 ? (
        <div role="radiogroup" aria-label="Bien abandonné" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 3, fontSize: 12.5 }}>
          {possibles.map((a) => (
            <label key={a.id} style={{ display: "flex", gap: 6, alignItems: "center", minWidth: 0 }}>
              <input type="radio" name={`retour-bien-${dossierId}`} checked={saisie.acquisition_id === a.id} onChange={() => maj("acquisition_id", a.id)} disabled={enCours} />
              <span style={{ minWidth: 0 }}>{nomAcquisition(a)}{a.compromis_signe_le ? " · sous compromis" : a.offre_acceptee_le ? " · offre acceptée" : ""}</span>
            </label>
          ))}
          <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input type="radio" name={`retour-bien-${dossierId}`} checked={saisie.acquisition_id === SANS_BIEN} onChange={() => maj("acquisition_id", SANS_BIEN)} disabled={enCours} />
            Aucun bien à marquer abandonné
          </label>
        </div>
      ) : (
        <div data-sans-acquisition="oui" style={{ fontSize: 12, color: T.textMuted }}>
          Aucune acquisition en cours n'est enregistrée dans l'onglet Acquisition : aucun bien ne sera marqué abandonné. Le motif reste noté dans le commentaire des étapes.
        </div>
      )}

      <label data-option-plus-tard="oui" style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", fontSize: 12.5, minWidth: 0 }}>
        <input type="checkbox" checked={!!saisie.plusTard} onChange={(e) => maj("plusTard", e.target.checked)} disabled={enCours} />
        {LIBELLE_OPTION_PLUS_TARD.replace(" …", "")}
        {saisie.plusTard && <input className="inv-inp" type="date" min={aujourdhui ? lendemain(aujourdhui) : undefined} value={saisie.dateReprise}
          onChange={(e) => maj("dateReprise", e.target.value)} disabled={enCours} aria-label="Date de reprise de la recherche" />}
      </label>
      {saisie.plusTard && (
        <div style={{ fontSize: 12, color: T.textMuted }}>
          Le dossier sera aussi décalé jusqu'à cette date : carte grisée dans la frise, rappel à la date, reprise par « Reprendre le dossier ».
        </div>
      )}

      {erreurs.length > 0 && <div role="alert" style={{ fontSize: 12, color: "#be123c" }}>{erreurs.join(" ")}</div>}

      {preparation ? (
        <div data-retour-recap="oui" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 4, fontSize: 12.5, border: "1px solid #fecdd3", background: "#fff1f2", borderRadius: 8, padding: 8, color: "#7f1d1d" }}>
          <div style={{ fontWeight: 900 }}>À confirmer : {preparation.recap.phrase}.</div>
          <div>Motif : {preparation.recap.motif}</div>
          {preparation.recap.etapes.length > 0 && (
            <ul style={{ margin: "0 0 0 16px", padding: 0 }}>
              {preparation.recap.etapes.map((e) => <li key={e.etape}>{e.libelle} : {e.avant} → À venir</li>)}
            </ul>
          )}
          <div>Recherche : {preparation.recap.recherche.avant} → En cours · prochaine action « Relancer la recherche » · {preparation.recap.decalage ? `échéance ${dateFr(preparation.recap.decalage.dateReprise)}` : "sans échéance"} · Profero agit.</div>
          {preparation.recap.taches > 0 && <div>Tâches encore ouvertes de ces étapes : passées « non concerné » (aucune suppression).</div>}
          <div>{preparation.recap.bien ? `Bien « ${preparation.recap.bien} » : marqué abandonné aujourd'hui, avec le motif (gardé dans l'historique).` : `Aucun bien marqué abandonné : ${preparation.recap.sansBienRaison}.`}</div>
          {preparation.recap.decalage && <div data-retour-decalage="oui">Dossier décalé jusqu'au {dateFr(preparation.recap.decalage.dateReprise)} (motif interne : {preparation.recap.decalage.motif}) : écrit en dernier ; carte grisée dans sa phase, rappel à la date, reprise manuelle.</div>}
          {preparation.recap.ignorees.length > 0 && <div style={{ fontWeight: 700 }}>Non concernées par ce geste : {preparation.recap.ignorees.join(" ; ")}.</div>}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
            <button className="inv-btn inv-btn-sm" style={{ background: "#dc2626", color: "#fff", borderColor: "#dc2626" }} onClick={confirmer} disabled={enCours}>
              {enCours ? "Enregistrement…" : "Confirmer le retour à la recherche"}
            </button>
            <button className="inv-btn inv-btn-sm" onClick={() => setPreparation(null)} disabled={enCours}>Modifier</button>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button className="inv-btn inv-btn-blue inv-btn-sm" onClick={preparer} disabled={enCours}>Voir le récapitulatif</button>
          <button className="inv-btn inv-btn-sm" onClick={onAnnuler} disabled={enCours}>Annuler</button>
        </div>
      )}
    </div>
  );
}
