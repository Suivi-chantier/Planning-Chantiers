// src/Portail/MonDossierEcran.jsx — AFFICHAGE de « Mes informations » (espace client).
//
// Composant d'affichage pur : aucun appel à la base. Les données arrivent en paramètre
// (chargées par MonDossier.jsx) ; l'enregistrement passe par les fonctions reçues
// (onEnregistrer, onMajTelephone, onRecharger). En lecture seule (aperçu du bureau) :
// champs désactivés, aucun bouton d'enregistrement, d'envoi, d'ajout ou de retrait.
import React, { useEffect, useMemo, useState } from "react";
import { SECTIONS, SCHEMA, avancementClient } from "./portailChamps";
import { etatDemandeTelephone } from "./portailVue";
import { C } from "./portailCharte";

// Couleurs : charte bleu nuit et or de l'espace client (portailCharte.mjs ← CHARTE_FICHE).
const CSS = `
  .md-grille{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:14px}
  .md-champ{min-width:0}
  .md-champ label{display:block;font-size:15px;font-weight:600;margin-bottom:6px}
  .md-case label{display:flex;gap:10px;align-items:center;font-weight:500;min-height:44px;cursor:pointer}
  .md-case input{width:22px;height:22px;accent-color:${C.marine};flex:none}
  .md-unite{color:${C.doux};font-weight:400}
  .md-liste-item{border:1px solid ${C.bord};border-radius:12px;padding:14px;margin-top:10px;background:#fff}
  .md-onglets{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,148px),1fr));gap:8px}
  .md-onglet{font:inherit;text-align:left;border:1px solid ${C.bord};border-radius:12px;background:#fff;color:${C.texte};padding:10px 12px;cursor:pointer;min-height:56px;min-width:0}
  .md-onglet[aria-selected="true"]{border:2px solid ${C.or};background:${C.creme};padding:9px 11px}
  .md-bloc{border-top:1px solid ${C.bord};margin-top:20px;padding-top:16px}
  .md-message{font-size:15px;margin-bottom:10px}
`;
const STATUT = {
  vide: { t: "À compléter", c: C.doux }, brouillon: { t: "Brouillon enregistré", c: C.ambre },
  soumis: { t: "Envoyé à votre conseiller", c: C.bleu }, valide: { t: "Pris en compte", c: C.vert }, refuse: { t: "À revoir avec votre conseiller", c: C.rouge },
};
const VIDE = Object.freeze({}); // référence stable : un objet neuf à chaque affichage effacerait la saisie en cours
const dateFr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");

/** Valeurs affichées dans le formulaire : ce que Profero connaît, complété par la saisie du client. */
const valeursInitiales = (reponses, connu) =>
  Object.fromEntries(SECTIONS.map((s) => [s.cle, { ...((connu || {})[s.cle] || {}), ...((reponses || {})[s.cle]?.donnees || {}) }]));

function Champ({ def, valeur, onChange, id, desactive }) {
  const lib = <>{def.l}{def.u ? <span className="md-unite"> ({def.u})</span> : null}</>;
  if (def.t === "bool") {
    return <div className="md-champ md-case" style={{ gridColumn: "1 / -1" }}><label>
      <input type="checkbox" disabled={desactive} checked={valeur === true} onChange={(e) => onChange(e.target.checked)} />{def.l}</label></div>;
  }
  if (def.t === "enum") {
    return <div className="md-champ"><label htmlFor={id}>{lib}</label>
      <select id={id} className="pc-input" disabled={desactive} value={valeur ?? ""} onChange={(e) => onChange(e.target.value)}><option value="">—</option>{def.o.map((o) => <option key={o}>{o}</option>)}</select></div>;
  }
  const type = def.t === "date" ? "date" : "text";
  return <div className="md-champ"><label htmlFor={id}>{lib}</label>
    <input id={id} className="pc-input" type={type} disabled={desactive} inputMode={def.t === "num" ? "decimal" : undefined} value={valeur ?? ""} onChange={(e) => onChange(e.target.value)} /></div>;
}

function Section({ cle, valeurs, setValeurs, desactive, lectureSeule }) {
  const sch = SCHEMA[cle];
  const maj = (k, v) => setValeurs({ ...valeurs, [k]: v });
  const majItem = (liste, i, k, v) => setValeurs({ ...valeurs, [liste]: valeurs[liste].map((it, j) => (j === i ? { ...it, [k]: v } : it)) });
  return (
    <fieldset disabled={desactive} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      <div className="md-grille">
        {Object.entries(sch.champs).map(([k, def]) => <Champ key={k} id={`md-${cle}-${k}`} def={def} valeur={valeurs[k]} desactive={desactive} onChange={(v) => maj(k, v)} />)}
      </div>
      {Object.entries(sch.listes).map(([liste, l]) => {
        const items = Array.isArray(valeurs[liste]) ? valeurs[liste] : [];
        return (
          <div key={liste} style={{ marginTop: 16 }}>
            <div style={{ fontWeight: 600 }}>{l.l}</div>
            {items.map((it, i) => (
              <div key={i} className="md-liste-item">
                <div className="md-grille">{Object.entries(l.champs).map(([k, def]) => <Champ key={k} id={`md-${cle}-${liste}-${i}-${k}`} def={def} valeur={it[k]} desactive={desactive} onChange={(v) => majItem(liste, i, k, v)} />)}</div>
                {!lectureSeule && <button type="button" className="pc-btn" style={{ marginTop: 10 }} onClick={() => setValeurs({ ...valeurs, [liste]: items.filter((_, j) => j !== i) })}>Retirer</button>}
              </div>
            ))}
            {!lectureSeule && items.length < l.max && <button type="button" className="pc-btn" style={{ marginTop: 10 }} onClick={() => setValeurs({ ...valeurs, [liste]: [...items, {}] })}>{l.ajout}</button>}
          </div>
        );
      })}
    </fieldset>
  );
}

/**
 * @param etat       "chargement" | "pret" | "erreur"
 * @param reponses   section -> { statut, donnees, soumis_le, traite_le, note_traitement, ... } (vue portail_reponses)
 * @param connu      valeurs déjà connues de Profero (fonction portail_donnees_dossier)
 * @param telephone  téléphone actuel du client (celui de la fiche : un nouveau numéro attend la validation du conseiller)
 *                   La demande de changement éventuelle arrive dans reponses.telephone.
 * @param lectureSeule  vrai pour l'aperçu du bureau
 * @param onEnregistrer(section, donnees, soumettre) -> Promise<{ error }>
 * @param onMajTelephone(telephone) -> Promise<{ error }>
 * @param onRecharger() -> Promise
 */
export default function MonDossierEcran({ etat, reponses = VIDE, connu = VIDE, telephone = "", lectureSeule = false, onEnregistrer, onMajTelephone, onRecharger }) {
  const [valeurs, setValeurs] = useState(() => valeursInitiales(reponses, connu)); // section -> valeurs en cours de saisie
  const [ouverte, setOuverte] = useState(SECTIONS[0].cle);
  const [message, setMessage] = useState("");
  const [erreur, setErreur] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [tel, setTel] = useState(telephone || "");
  const [messageTel, setMessageTel] = useState("");
  const [erreurTel, setErreurTel] = useState(false);
  // Après chaque chargement, le formulaire repart de ce qui est enregistré (comme avant le découpage).
  useEffect(() => { setValeurs(valeursInitiales(reponses, connu)); }, [reponses, connu]);

  const progression = useMemo(() => avancementClient(reponses), [reponses]);
  const enregistrer = async (soumettre) => {
    if (lectureSeule || typeof onEnregistrer !== "function") return;
    setOccupe(true); setErreur(""); setMessage("");
    const { error } = await onEnregistrer(ouverte, valeurs[ouverte] || {}, soumettre);
    setOccupe(false);
    if (error) { setErreur("Votre saisie n'a pas pu être enregistrée. Réessayez dans un instant ou contactez votre conseiller."); return; }
    setMessage(soumettre ? "Merci ! Votre conseiller vérifie ces informations et les intègre à votre dossier." : "Brouillon enregistré. Vous pouvez poursuivre plus tard.");
    if (typeof onRecharger === "function") await onRecharger();
  };
  const majTel = async () => {
    if (lectureSeule || typeof onMajTelephone !== "function") return;
    setMessageTel(""); setErreurTel(false);
    const { error } = await onMajTelephone(tel);
    if (error) {
      setErreurTel(true);
      setMessageTel(error.code === "22023" ? "Numéro invalide : utilisez des chiffres, des espaces et le signe +." : "Votre numéro n'a pas pu être envoyé. Réessayez dans un instant ou contactez votre conseiller.");
      return;
    }
    setMessageTel(String(tel).trim() === String(telephone || "").trim()
      ? "C'est déjà le numéro connu de votre conseiller : rien à vérifier."
      : "Merci ! Votre conseiller va vérifier ce numéro avant de l'enregistrer.");
    if (typeof onRecharger === "function") await onRecharger();
  };
  const demandeTel = etatDemandeTelephone(reponses.telephone);

  if (etat === "erreur") return <div role="alert" className="pc-erreur">Impossible d'afficher vos informations pour le moment. Réessayez dans quelques instants ou contactez votre conseiller.</div>;
  if (etat !== "pret") return <div className="pc-info">Chargement de vos informations…</div>;
  const sec = SECTIONS.find((s) => s.cle === ouverte);
  const st = reponses[ouverte]?.statut || "vide";
  return (
    <div>
      <style>{CSS}</style>
      <p style={{ margin: "0 0 14px", color: C.doux, fontSize: 15 }}>
        Complétez ou corrigez vos informations à votre rythme, partie par partie. Des montants approximatifs suffisent pour commencer. Votre conseiller relit ce que vous envoyez avant de l'intégrer à votre dossier.
        {" "}<strong>{progression.envoyees} partie{progression.envoyees > 1 ? "s" : ""} sur {progression.total} envoyée{progression.envoyees > 1 ? "s" : ""}.</strong>
      </p>
      <div className="md-onglets" role="tablist">
        {progression.parSection.map((s) => (
          <button key={s.cle} role="tab" aria-selected={s.cle === ouverte} className="md-onglet" onClick={() => { setOuverte(s.cle); setMessage(""); setErreur(""); }}>
            <div style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{s.libelle}</div>
            <div style={{ fontSize: 13, color: (STATUT[s.statut] || STATUT.vide).c, fontWeight: 600 }}>{(STATUT[s.statut] || STATUT.vide).t}</div>
          </button>
        ))}
      </div>
      <div style={{ marginTop: 18 }}>
        <div style={{ fontSize: 19, fontWeight: 600, color: C.marine }}>{sec.libelle}</div>
        <div style={{ color: C.doux, fontSize: 15, margin: "2px 0 14px" }}>{sec.intro}</div>
        {st === "soumis" && <div className="md-message" style={{ color: C.bleu }}>Envoyé le {dateFr(reponses[ouverte].soumis_le)} : votre conseiller va vérifier ces informations. Vous pouvez encore les corriger puis les renvoyer.</div>}
        {st === "valide" && <div className="md-message" style={{ color: C.vert }}>Ces informations ont été prises en compte{reponses[ouverte].traite_le ? ` le ${dateFr(reponses[ouverte].traite_le)}` : ""}. Vous pouvez les corriger si besoin.</div>}
        {st === "refuse" && <div className="md-message" style={{ color: C.rouge }}>Votre conseiller souhaite revenir avec vous sur cette partie{reponses[ouverte].note_traitement ? ` : « ${reponses[ouverte].note_traitement} »` : "."}</div>}
        <Section cle={ouverte} valeurs={valeurs[ouverte] || {}} setValeurs={(v) => setValeurs({ ...valeurs, [ouverte]: v })} desactive={occupe || lectureSeule} lectureSeule={lectureSeule} />
        {erreur && <div role="alert" className="pc-erreur" style={{ marginTop: 12 }}>{erreur}</div>}
        {message && <div role="status" style={{ color: C.vert, marginTop: 12, fontSize: 15 }}>{message}</div>}
        {!lectureSeule && <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
          <button className="pc-btn" disabled={occupe} onClick={() => enregistrer(false)}>Enregistrer le brouillon</button>
          <button className="pc-btn pc-btn-or" disabled={occupe} onClick={() => enregistrer(true)}>Envoyer à mon conseiller</button>
        </div>}
      </div>
      <div className="md-bloc">
        <label htmlFor="md-telephone" className="pc-libelle" style={{ fontSize: 17, color: C.marine }}>Votre téléphone</label>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <input id="md-telephone" className="pc-input" style={{ flex: "1 1 200px", maxWidth: 280 }} inputMode="tel" disabled={lectureSeule} value={tel} onChange={(e) => setTel(e.target.value)} aria-label="Votre numéro de téléphone" />
          {!lectureSeule && <button className="pc-btn" onClick={majTel}>Enregistrer</button>}
          {messageTel && <span role={erreurTel ? "alert" : "status"} style={{ color: erreurTel ? C.rouge : C.vert, fontSize: 15 }}>{messageTel}</span>}
        </div>
        {demandeTel && <div data-demande-telephone={demandeTel.ton} role="status" style={{ color: { attente: C.bleu, valide: C.vert, refuse: C.rouge }[demandeTel.ton] || C.doux, fontSize: 15, marginTop: 10 }}>{demandeTel.texte}</div>}
        <div className="pc-meta" style={{ marginTop: 8 }}>Pour changer votre adresse e-mail (votre identifiant de connexion), il suffit de le demander à votre conseiller.</div>
      </div>
    </div>
  );
}
