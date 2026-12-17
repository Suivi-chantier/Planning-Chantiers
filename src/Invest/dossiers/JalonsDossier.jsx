// src/Invest/dossiers/JalonsDossier.jsx — bloc « Jalons » de la fiche dossier (projet crm-frise-4-phases, tâche 2).
// Phase courante + mini-jauge (●●○○ et jalon en cours nommé), les 4 phases et l'état de chacun des 15 jalons
// (fait + source + date / à faire / non renseigné / sans objet), et une case pour cocher à la main les jalons
// qu'aucune donnée ne prouve. La phase n'est jamais écrite : elle est recalculée (jalonsCoches.mjs → phasesCrm.mjs).
// Écriture : public.invest_dossier_jalons seulement (insert / update ; décocher = état « annule », rien n'est supprimé).
// Lecture impossible = dite, et aucune case n'est proposée (on ne coche pas un jalon dont on ignore l'état réel).
import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../../supabase";
import { vueJalons, preparerJalon, ETATS_COCHE } from "../crm/jalonsCoches";
import { Bloc, Pastille, COULEURS, dateFr, aujourdhuiIso } from "./MissionUi";

const COULEUR_ETAT = { fait: COULEURS.termine, a_faire: COULEURS.a_faire, non_renseigne: "#b45309", sans_objet: "#64748b" };

async function chargerSources(dossier) {
  const id = dossier.id;
  const r = await Promise.all([
    supabase.from("invest_mission_actions").select("action_title,status,completed_at,dossier_id").eq("dossier_id", id),
    supabase.from("invest_dossier_pieces").select("categorie,statut,recu_le").eq("dossier_id", id),
    supabase.from("invest_propositions").select("statut,date_proposition,montrer_client,bien:invest_biens(visite_data)").eq("client_id", dossier.client_id),
    supabase.from("invest_dossier_acquisitions").select("*").eq("dossier_id", id),
    supabase.from("invest_dossier_financements").select("dossier_statut,transmis_le").eq("dossier_id", id).maybeSingle(),
    supabase.from("invest_dossier_banques").select("statut,reponse_le").eq("dossier_id", id),
    supabase.from("invest_dossier_jalons").select("*").eq("dossier_id", id),
  ]);
  const noms = ["tâches", "documents", "biens proposés", "acquisition", "financement", "banques", "jalons cochés"];
  const erreurs = r.map((x, i) => (x.error ? `${noms[i]} : ${x.error.message}` : null)).filter(Boolean);
  const [rt, rp, rpr, ra, rf, rb, rj] = r;
  return {
    erreurs,
    sources: { taches: rt.data || [], pieces: rp.data || [], propositions: rpr.data || [], acquisitions: ra.data || [], financement: rf.data || null, banques: rb.data || [] },
    lignes: rj.data || [],
  };
}

export default function JalonsDossier({ T, dossier, etapes = [], monId = "", version = 0, style = null }) {
  const [etat, setEtat] = useState({ chargement: true, erreurs: [], sources: null, lignes: [] });
  const [rev, setRev] = useState(0);
  const [toutes, setToutes] = useState(false);
  const [form, setForm] = useState(null); // { jalon, etat, date, commentaire }
  const [message, setMessage] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const aujourdhui = aujourdhuiIso();

  useEffect(() => {
    let actif = true;
    if (!dossier?.id) return undefined;
    setEtat((e) => ({ ...e, chargement: true }));
    chargerSources(dossier).then((x) => { if (actif) setEtat({ chargement: false, ...x }); });
    return () => { actif = false; };
  }, [dossier?.id, version, rev]);

  const donnees = useMemo(() => (etat.sources ? { dossier, etapes, ...etat.sources } : null), [dossier, etapes, etat.sources]);
  const vue = useMemo(() => (donnees ? vueJalons(donnees, etat.lignes) : null), [donnees, etat.lignes]);

  if (!dossier?.id) return null;
  if (etat.chargement && !vue) return <Bloc T={T} titre="Jalons" style={style}><div style={{ fontSize: 12.5, color: T.textMuted }}>Lecture des jalons…</div></Bloc>;
  if (etat.erreurs.length) {
    return (
      <Bloc T={T} titre="Jalons" style={style}>
        <div data-jalons="illisible" style={{ fontSize: 12.5, color: "#be123c", overflowWrap: "anywhere" }}>
          Jalons : lecture impossible ({etat.erreurs.join(" · ")}). La phase du dossier ne peut pas être calculée ; aucune case n'est proposée.
        </div>
      </Bloc>
    );
  }
  if (!vue) return null;

  const enregistrer = async (cle, etatVoulu, date, commentaire) => {
    setMessage("");
    const jalons = vue.phases.flatMap((p) => p.jalons);
    const lus = Object.fromEntries(jalons.map((j) => [j.cle, j]));
    const prep = preparerJalon({ id: dossier.id, statut: dossier.statut, jalons: lus, lignes: etat.lignes }, cle, etatVoulu, date, aujourdhui,
      { commentaire, parId: monId || null, maintenant: new Date().toISOString() });
    if (prep.erreurs.length) { setMessage(prep.erreurs.join(" ")); return; }
    setEnvoi(true);
    const req = prep.operation === "insert"
      ? supabase.from("invest_dossier_jalons").insert(prep.ligne).select("*")
      : supabase.from("invest_dossier_jalons").update(prep.ligne).eq("id", prep.existante.id).select("*");
    const { data, error } = await req;
    setEnvoi(false);
    if (error) { setMessage(`Enregistrement impossible : ${error.message}`); return; }
    if (!data?.length) { setMessage("Enregistrement refusé (droits insuffisants)."); return; }
    // Phase avant / après, calculées par le module à partir des mêmes données (rien d'autre n'est écrit).
    const lignesApres = [...etat.lignes.filter((l) => l.jalon !== cle), data[0]];
    const apres = vueJalons(donnees, lignesApres);
    const libelle = jalons.find((j) => j.cle === cle)?.libelle ?? cle;
    const action = etatVoulu === "annule" ? "décoché" : etatVoulu === "sans_objet" ? "marqué sans objet" : "coché";
    const changement = apres.phase?.cle !== vue.phase?.cle
      ? ` Le dossier passe en phase ${apres.phase ? `${apres.phase.numero} ${apres.phase.libelle}` : "« indéterminée »"}.` : "";
    setMessage(`« ${libelle} » ${action}.${changement}`);
    setForm(null); setRev((x) => x + 1);
  };

  const phasesVisibles = toutes || !vue.phase ? vue.phases : vue.phases.filter((p) => p.courante);
  return (
    <Bloc T={T} titre="Jalons" style={style} action={<button type="button" className="inv-btn inv-btn-sm" onClick={() => setToutes((v) => !v)} aria-expanded={toutes}>{toutes ? "Phase en cours" : "Les 4 phases"}</button>}>
      <div data-jalons="oui" style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
        <EnTete T={T} vue={vue} />
        {message && <div style={{ fontSize: 12.5, padding: "6px 10px", borderRadius: 8, background: T.accentBg, color: T.text, overflowWrap: "anywhere" }}>{message}</div>}
        {phasesVisibles.map((p) => (
          <div key={p.cle} style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11.5, fontWeight: 900, color: p.courante ? T.accent : T.textSub, marginBottom: 4 }}>
              {p.numero}. {p.libelle}{p.courante ? " · phase en cours" : ""} <span style={{ fontWeight: 600, color: T.textMuted }}>— sortie : {p.sortie}</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {p.jalons.map((j) => (
                <LigneJalon key={j.cle} T={T} j={j} ouvert={form?.jalon === j.cle} form={form} setForm={setForm} envoi={envoi} aujourdhui={aujourdhui}
                  onEnregistrer={enregistrer} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </Bloc>
  );
}

function EnTete({ T, vue }) {
  if (vue.horsFrise) return <div style={{ fontSize: 12.5, color: T.textSub, overflowWrap: "anywhere" }}><b>{vue.horsFrise.libelle}</b> — {vue.raison}</div>;
  if (vue.indeterminee || !vue.phase) return <div style={{ fontSize: 12.5, color: "#be123c", overflowWrap: "anywhere" }}><b>Phase indéterminée</b> — {vue.raison}</div>;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 2 }}>
      <div style={{ fontSize: 13.5, fontWeight: 900, color: T.text, overflowWrap: "anywhere" }}>
        Phase {vue.phase.numero} · {vue.phase.libelle}{" "}
        <span aria-label={`${vue.jauge.atteints} jalons sur ${vue.jauge.total}`} style={{ color: T.accent, letterSpacing: 2 }}>{vue.points}</span>
      </div>
      <div style={{ fontSize: 12, color: T.textSub, overflowWrap: "anywhere" }}>
        {vue.enCours ? <>Jalon en cours : <b>{vue.enCours.libelle}</b> ({ETATS_LIBELLE[vue.enCours.etat] ?? vue.enCours.etat})</> : "Tous les jalons de la phase sont atteints."}
      </div>
      {vue.remarques.map((r) => <div key={r} style={{ fontSize: 11.5, color: "#b45309", overflowWrap: "anywhere" }}>{r}</div>)}
    </div>
  );
}
const ETATS_LIBELLE = { fait: "fait", a_faire: "à faire", non_renseigne: "non renseigné", sans_objet: "sans objet" };

function LigneJalon({ T, j, ouvert, form, setForm, envoi, aujourdhui, onEnregistrer }) {
  const couleur = COULEUR_ETAT[j.etat] ?? T.textMuted;
  return (
    <div data-jalon={j.cle} style={{ border: `1px solid ${T.rowBorder || T.border}`, borderRadius: 8, padding: "5px 8px", minWidth: 0 }}>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 8, alignItems: "center" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", minWidth: 0 }}>
            <span style={{ fontSize: 12.5, fontWeight: 800, color: T.text }}>{j.libelle}</span>
            <Pastille couleur={couleur}>{j.etatLibelle}{j.date ? ` · ${dateFr(j.date)}` : ""}</Pastille>
          </div>
          <div style={{ fontSize: 11, color: T.textMuted, overflowWrap: "anywhere" }}>
            {j.source}{j.manuel?.commentaire ? ` — « ${j.manuel.commentaire} »` : ""}
          </div>
        </div>
        <div style={{ display: "flex", gap: 4 }}>
          {j.cochable && !j.manuel && !ouvert && (
            <button type="button" className="inv-btn inv-btn-sm" onClick={() => setForm({ jalon: j.cle, etat: "fait", date: aujourdhui, commentaire: "" })}>Cocher</button>
          )}
          {j.decochable && (
            <button type="button" className="inv-btn inv-btn-sm" disabled={envoi}
              onClick={() => { if (window.confirm(`Décocher « ${j.libelle} » ? La trace du cochage est conservée.`)) onEnregistrer(j.cle, "annule", null, null); }}>Décocher</button>
          )}
        </div>
      </div>
      {ouvert && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 150px), 1fr))", gap: 6, marginTop: 6, alignItems: "end" }}>
          <label style={{ fontSize: 11, color: T.textMuted, minWidth: 0 }}>État
            <select className="inv-sel" value={form.etat} onChange={(e) => setForm({ ...form, etat: e.target.value })} style={{ width: "100%" }}>
              <option value="fait">{ETATS_COCHE.fait}</option>
              <option value="sans_objet">{ETATS_COCHE.sans_objet}</option>
            </select>
          </label>
          <label style={{ fontSize: 11, color: T.textMuted, minWidth: 0 }}>Date{form.etat === "fait" ? "" : " (facultative)"}
            <input type="date" className="inv-inp" max={aujourdhui} value={form.date || ""} onChange={(e) => setForm({ ...form, date: e.target.value })} style={{ width: "100%" }} />
          </label>
          <label style={{ fontSize: 11, color: T.textMuted, minWidth: 0, gridColumn: "1 / -1" }}>Commentaire (facultatif)
            <input type="text" className="inv-inp" maxLength={1000} value={form.commentaire} onChange={(e) => setForm({ ...form, commentaire: e.target.value })} style={{ width: "100%", textAlign: "left" }} />
          </label>
          <div style={{ display: "flex", gap: 6, gridColumn: "1 / -1" }}>
            <button type="button" className="inv-btn inv-btn-blue inv-btn-sm" disabled={envoi} onClick={() => onEnregistrer(j.cle, form.etat, form.date, form.commentaire)}>{envoi ? "Enregistrement…" : "Enregistrer"}</button>
            <button type="button" className="inv-btn inv-btn-sm" onClick={() => setForm(null)}>Annuler</button>
          </div>
        </div>
      )}
    </div>
  );
}
