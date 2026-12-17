// src/Invest/dossiers/SignatureNotaire.jsx — Geste « Signature chez le notaire » (projet issue-projet-client, tâche 3),
// ouvert depuis « Autres actions » des étapes d'achat (Financement, Structuration, Acquisition).
//
// 1. Lit, à l'ouverture, le dossier, ses étapes, ses acquisitions et ses documents (données fraîches).
// 2. Le conseiller saisit la date de signature (obligatoire, pas dans le futur) et joint l'acte (PDF obligatoire).
// 3. Récapitulatif, puis confirmation explicite.
// 4. Écritures préparées par signatureNotaire.mjs (pur), exécutées UNE PAR UNE dans l'ordre :
//    fichier déposé (bucket invest-documents, dossier de la mission), ligne de document « Acte authentique »,
//    étapes d'achat terminées, Suivi en cours, acquisition marquée acte signé. Le dossier n'est PAS clôturé.
//    Arrêt à la première écriture refusée : le message dit ce qui est fait et ce qui ne l'est pas, puis l'appelant
//    recharge. Si la ligne de document est refusée, le fichier déposé à l'instant est retiré (même règle que
//    l'onglet Documents : pas de fichier orphelin) et rien d'autre n'est écrit. Rien d'existant n'est supprimé.
import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "../../supabase";
import {
  LIBELLE_GESTE_SIGNATURE, SANS_ACQUISITION, acquisitionsSignables, acquisitionsNonSignables, nomAcquisition,
  preparerSignatureNotaire, messageEchecSignature, messageReussiteSignature,
} from "./signatureNotaire";

const BUCKET = "invest-documents";
const TABLE_DE = {
  piece_acte: "invest_dossier_pieces",
  etape: "invest_dossier_etapes",
  suivi: "invest_dossier_etapes",
  acquisition_acte: "invest_dossier_acquisitions",
};
const REFUS = "modification refusée (droits insuffisants ou ligne introuvable)";

/** Exécute UNE écriture préparée ; renvoie "" si elle est complète, sinon la raison. */
async function executer(e, fichier) {
  if (e.type === "depot_fichier") {
    const { error } = await supabase.storage.from(BUCKET).upload(e.chemin, fichier, { contentType: e.contentType, upsert: false });
    return error ? error.message : "";
  }
  if (e.type === "piece_acte") {
    const { data, error } = await supabase.from(TABLE_DE.piece_acte).insert(e.ligne).select("id");
    if (error) return /duplicate|unique/i.test(error.message) ? "un acte à cette date est déjà rangé dans les documents" : error.message;
    return data?.length ? "" : REFUS;
  }
  const { data, error } = await supabase.from(TABLE_DE[e.type]).update(e.patch).eq("id", e.id).select("id");
  if (error) return error.message;
  return data?.length ? "" : REFUS;
}

export default function SignatureNotaire({ T, dossierId, monId = "", auteur = "", aujourdhui, onAnnuler, onTermine }) {
  const [lecture, setLecture] = useState({ chargement: true, erreur: "", dossier: null, lignes: [], acquisitions: [], pieces: [] });
  const [saisie, setSaisie] = useState({ date_signature: "", acquisition_id: "" });
  const [fichier, setFichier] = useState(null);
  const [preparation, setPreparation] = useState(null); // { ecritures, recap } affiché avant confirmation
  const [erreurs, setErreurs] = useState([]);
  const [enCours, setEnCours] = useState(false);

  const charger = useCallback(async () => {
    setLecture((l) => ({ ...l, chargement: true, erreur: "" }));
    const [rD, rE, rA, rP] = await Promise.all([
      supabase.from("invest_dossiers").select("id,client_id,statut").eq("id", dossierId).maybeSingle(),
      supabase.from("invest_dossier_etapes").select("*").eq("dossier_id", dossierId),
      supabase.from("invest_dossier_acquisitions").select("id,libelle,compromis_signe_le,acte_signe_le,abandon_le,created_at")
        .eq("dossier_id", dossierId).order("created_at", { ascending: true }),
      supabase.from("invest_dossier_pieces").select("id,genre,categorie,libelle,chemin,recu_le").eq("dossier_id", dossierId),
    ]);
    const erreur = [rD.error && `dossier : ${rD.error.message}`, !rD.error && !rD.data && "dossier introuvable", rE.error && `étapes : ${rE.error.message}`,
      rA.error && `acquisitions : ${rA.error.message}`, rP.error && `documents : ${rP.error.message}`].filter(Boolean).join(" · ");
    setLecture({ chargement: false, erreur, dossier: rD.data || null, lignes: rE.data || [], acquisitions: rA.data || [], pieces: rP.data || [] });
  }, [dossierId]);
  useEffect(() => { charger(); }, [charger]);

  const maj = (k, v) => { setSaisie((s) => ({ ...s, [k]: v })); setPreparation(null); };
  const signables = acquisitionsSignables(lecture.acquisitions, saisie.date_signature);
  const nonSignables = acquisitionsNonSignables(lecture.acquisitions, saisie.date_signature);
  // Un seul bien possible : choisi d'office (modifiable) ; plusieurs : le conseiller choisit.
  useEffect(() => {
    if (signables.length === 1 && !saisie.acquisition_id) setSaisie((s) => ({ ...s, acquisition_id: signables[0].id }));
    if (!signables.length && saisie.acquisition_id && saisie.acquisition_id !== SANS_ACQUISITION) setSaisie((s) => ({ ...s, acquisition_id: "" }));
  }, [signables.map((a) => a.id).join(","), saisie.acquisition_id]);
  const etiquette = (txt) => <div style={{ fontSize: 11, color: T.textMuted, fontWeight: 800 }}>{txt}</div>;

  const preparer = () => {
    const r = preparerSignatureNotaire({
      dossier: lecture.dossier, lignes: lecture.lignes, acquisitions: lecture.acquisitions, pieces: lecture.pieces,
      saisie: { ...saisie, acquisition_id: saisie.acquisition_id || (signables.length ? "" : SANS_ACQUISITION) },
      fichier: fichier ? { nom: fichier.name, type: fichier.type, taille: fichier.size } : null,
      monId, auteur, aujourdhui, maintenantIso: new Date().toISOString(), horodatage: Date.now(),
    });
    setErreurs(r.erreurs);
    setPreparation(r.erreurs.length ? null : r);
  };

  const confirmer = async () => {
    if (!preparation || !fichier) return;
    setEnCours(true); setErreurs([]);
    const { ecritures, recap } = preparation;
    for (let i = 0; i < ecritures.length; i += 1) {
      const raison = await executer(ecritures[i], fichier);
      if (raison) {
        // Ligne de document refusée : le fichier déposé à l'instant (et lui seul) est retiré, rien d'autre n'est écrit.
        if (ecritures[i].type === "piece_acte") await supabase.storage.from(BUCKET).remove([ecritures[i].chemin]);
        setEnCours(false); setPreparation(null);
        onTermine?.({ ok: false, message: messageEchecSignature(ecritures, i, raison) });
        return;
      }
    }
    setEnCours(false); setPreparation(null);
    onTermine?.({ ok: true, message: messageReussiteSignature(recap) });
  };

  const cadre = { border: "2px solid #16a34a", background: T.input, borderRadius: 12, padding: "10px 12px", minWidth: 0 };
  if (lecture.chargement) return <div data-signature-notaire="chargement" style={cadre}><div style={{ fontSize: 12.5, color: T.textMuted }}>Lecture du dossier…</div></div>;
  if (lecture.erreur) {
    return (
      <div data-signature-notaire="illisible" role="alert" style={cadre}>
        <div style={{ fontSize: 12.5, color: "#be123c", fontWeight: 700 }}>Lecture impossible ({lecture.erreur}) : la signature ne peut pas être préparée.</div>
        <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
          <button className="inv-btn inv-btn-sm" onClick={charger}>Réessayer</button>
          <button className="inv-btn inv-btn-sm" onClick={onAnnuler}>Annuler</button>
        </div>
      </div>
    );
  }

  return (
    <div data-signature-notaire="formulaire" style={{ ...cadre, display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 7, overflowWrap: "anywhere" }}>
      <div style={{ fontSize: 10, color: T.textMuted, fontWeight: 900, textTransform: "uppercase", letterSpacing: .8 }}>{LIBELLE_GESTE_SIGNATURE}</div>
      <div style={{ fontSize: 12, color: T.text }}>
        L'acte est rangé dans les documents de la mission, les étapes d'achat sont terminées et le dossier passe en Suivi. Le dossier n'est pas clôturé.
      </div>

      {etiquette("Date de signature *")}
      <input className="inv-inp" type="date" value={saisie.date_signature} max={aujourdhui} onChange={(e) => maj("date_signature", e.target.value)} disabled={enCours}
        aria-label="Date de signature de l'acte (obligatoire)" style={{ width: "100%", boxSizing: "border-box", minWidth: 0 }} />

      {etiquette("Acte authentique (PDF) *")}
      <input type="file" accept="application/pdf,.pdf" onChange={(e) => { setFichier(e.target.files?.[0] || null); setPreparation(null); }} disabled={enCours}
        aria-label="Acte authentique, fichier PDF (obligatoire)" style={{ width: "100%", boxSizing: "border-box", minWidth: 0, fontSize: 12 }} />

      {etiquette("Bien acheté (onglet Acquisition)")}
      {signables.length > 0 ? (
        <div role="radiogroup" aria-label="Bien acheté" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 3, fontSize: 12.5 }}>
          {signables.map((a) => (
            <label key={a.id} style={{ display: "flex", gap: 6, alignItems: "center", minWidth: 0 }}>
              <input type="radio" name={`signature-bien-${dossierId}`} checked={saisie.acquisition_id === a.id} onChange={() => maj("acquisition_id", a.id)} disabled={enCours} />
              <span style={{ minWidth: 0 }}>{nomAcquisition(a)} · sous compromis</span>
            </label>
          ))}
          <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input type="radio" name={`signature-bien-${dossierId}`} checked={saisie.acquisition_id === SANS_ACQUISITION} onChange={() => maj("acquisition_id", SANS_ACQUISITION)} disabled={enCours} />
            Ne mettre à jour aucune acquisition
          </label>
        </div>
      ) : (
        <div data-sans-acquisition="oui" style={{ fontSize: 12, color: T.textMuted }}>
          {nonSignables.length
            ? `Aucune acquisition ne peut recevoir l'acte (${nonSignables.map((x) => `« ${x.libelle} » : ${x.raison}`).join(" ; ")}) : l'onglet Acquisition ne sera pas modifié.`
            : "Aucune acquisition en cours n'est enregistrée dans l'onglet Acquisition : rien n'y sera modifié."}
        </div>
      )}

      {erreurs.length > 0 && <div role="alert" style={{ fontSize: 12, color: "#be123c" }}>{erreurs.join(" ")}</div>}

      {preparation ? (
        <div data-signature-recap="oui" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 4, fontSize: 12.5, border: "1px solid #bbf7d0", background: "#f0fdf4", borderRadius: 8, padding: 8, color: "#14532d" }}>
          <div style={{ fontWeight: 900 }}>À confirmer — {preparation.recap.libelle} : {preparation.recap.phrase}.</div>
          <div>Acte « {preparation.recap.fichier} » : rangé dans les documents de la mission (Pièces du client · Acte authentique).</div>
          {preparation.recap.etapes.length > 0 && (
            <ul style={{ margin: "0 0 0 16px", padding: 0 }}>
              {preparation.recap.etapes.map((e) => (
                <li key={e.etape}>{e.libelle} : {e.apres ? `${e.avant} → ${e.apres}` : `${e.avant} (inchangée)`}{e.apres === "Non applicable" ? " — pas suivie dans le CRM avant l'acte" : ""}{e.note ? ` — ${e.note}` : ""}</li>
              ))}
            </ul>
          )}
          <div>{preparation.recap.suivi ? `Suivi : ${preparation.recap.suivi.avant} → En cours · prochaine action « Lancer travaux / mise en location » · sans échéance · Profero agit.` : "Suivi : déjà en cours (prochaine action conservée)."}</div>
          <div>{preparation.recap.bien ? `Bien « ${preparation.recap.bien} » : acte signé à cette date (onglet Acquisition).` : `Onglet Acquisition non modifié : ${preparation.recap.sansBienRaison}.`}</div>
          {preparation.recap.anterieures.length > 0 && <div>Étapes antérieures encore ouvertes, laissées telles quelles : {preparation.recap.anterieures.join(" ; ")}.</div>}
          <div style={{ fontWeight: 700 }}>Le dossier reste dans le CRM, en Suivi : il n'est pas clôturé.</div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
            <button className="inv-btn inv-btn-sm" style={{ background: "#16a34a", color: "#fff", borderColor: "#16a34a" }} onClick={confirmer} disabled={enCours}>
              {enCours ? "Enregistrement…" : "Confirmer la signature"}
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
