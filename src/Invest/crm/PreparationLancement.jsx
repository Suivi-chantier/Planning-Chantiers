// src/Invest/crm/PreparationLancement.jsx — CRM Clients → « Préparation du lancement » du portail client
// (projet lancement-portail-client, tâche 2). Vue BUREAU seulement, lecture seule, aucun e-mail.
//
// Une ligne par client concerné (dossier ouvert, actif ou en pause), une case par point de contrôle, qui doit
// agir, et un lien vers la fiche du client. En tête : la synthèse (prêts, pas prêts, à confirmer, ratés par point).
// Lecture : chargerPretPortail() — la MÊME que la pastille de la fiche client ; calcul : pretPortailListe() ;
// mise en forme : preparationLancement.mjs. Aucun recalcul ici.
// États distincts : chargement, erreur (jamais « aucun client »), vide, tableau.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../supabase";
import { pretPortailListe, POINTS_PRET } from "./pretPortail.js";
import { chargerPretPortail } from "./pretPortailChargement.js";
import { preparationLancement, etatTableau } from "./preparationLancement.js";
import { POINT, COULEUR_CLIENT } from "./PretPortailClient";
import { estUtilisateurCourant } from "../annuaire.mjs";
import { MARQUE } from "../../constants";
import { FilAriane, Pastille, Discret, Vide, aujourdhuiIso, GRIS, ROUGE, ORANGE, VERT, BLEU } from "./ui";

const COLONNES = "minmax(150px,1.4fr) minmax(90px,.8fr) repeat(8, minmax(0,1fr))";
const CSS = `
  .prep-ent,.prep-lig{display:grid;grid-template-columns:${COLONNES};gap:8px;align-items:center;padding:8px 12px;min-width:0}
  .prep-ent{font-size:10.5px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;border-radius:10px 10px 0 0}
  .prep-lig{border-bottom:1px solid var(--crm-bord);font-size:12.5px}
  .prep-case{display:flex;gap:5px;align-items:center;min-width:0;font-weight:700;font-size:12px}
  .prep-case-lib{display:none}
  .prep-synth{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:12px 0}
  .prep-points{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px 14px;font-size:12.5px}
  @media (max-width:1100px){
    .prep-ent{display:none}
    .prep-lig{grid-template-columns:1fr 1fr;gap:6px 12px;padding:12px}
    .prep-lig .prep-tete{grid-column:1 / -1}
    .prep-case-lib{display:inline;font-weight:600}
    .prep-points{grid-template-columns:1fr 1fr}
  }
  @media (max-width:520px){
    .prep-lig{grid-template-columns:1fr}
    .prep-synth{grid-template-columns:1fr 1fr}
    .prep-points{grid-template-columns:1fr}
  }
`;

function Case({ c }) {
  const s = POINT[c.etat] || POINT.illisible;
  const bulle = [c.detail, c.qui ? `Qui agit : ${c.qui}` : null].filter(Boolean).join("\n");
  return (
    <div className="prep-case" title={bulle} data-etat-point={c.etat}>
      <span aria-hidden="true" style={{ color: s.couleur, fontWeight: 900, width: 12, textAlign: "center", flexShrink: 0 }}>{s.signe}</span>
      <span className="prep-case-lib">{c.libelle} :</span>
      <span style={{ color: s.couleur }}>{s.texte}</span>
    </div>
  );
}

function Ligne({ T, l, onClient }) {
  const [ouvert, setOuvert] = useState(false);
  const aFaire = l.cases.filter((c) => c.etat !== "ok" && c.etat !== "sans_objet");
  return (
    <div style={{ borderBottom: `1px solid ${T.border}` }}>
      <div className="prep-lig" style={{ borderBottom: "none" }}>
        <div className="prep-tete" style={{ minWidth: 0 }}>
          <button type="button" onClick={() => onClient(l.clientId)} title="Ouvrir la fiche du client"
            style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: "inherit", fontWeight: 800, fontSize: 13.5, color: BLEU, textAlign: "left", textDecoration: "underline" }}>
            {l.nom}
          </button>
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 3 }}>
            <Pastille couleur={COULEUR_CLIENT[l.etat] || GRIS}>{l.titre}</Pastille>
            {aFaire.length > 0 && (
              <button type="button" className="inv-btn inv-btn-sm" aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)} style={{ fontSize: 11.5, padding: "2px 8px" }}>
                {ouvert ? "Masquer" : "Ce qui manque"}
              </button>
            )}
          </div>
        </div>
        <div style={{ minWidth: 0, fontSize: 12.5, color: T.textSub }}>
          <div style={{ fontWeight: 700, color: T.text }}>{l.conseiller}</div>
          {l.acteurs.filter((a) => a !== l.conseiller).map((a) => <div key={a} style={{ fontSize: 11.5 }}>+ {a}</div>)}
        </div>
        {l.cases.map((c) => <Case key={c.cle} c={c} />)}
      </div>
      {ouvert && (
        <ul style={{ listStyle: "none", margin: 0, padding: "0 12px 10px" }}>
          {aFaire.map((c) => {
            const s = POINT[c.etat] || POINT.illisible;
            return (
              <li key={c.cle} style={{ padding: "5px 0", borderTop: `1px dashed ${T.border}`, fontSize: 12.5 }}>
                <span style={{ fontWeight: 800, color: T.text }}>{c.libelle}</span> <span style={{ color: s.couleur, fontWeight: 700 }}>· {s.texte}</span>
                <div style={{ color: T.textSub, overflowWrap: "anywhere" }}>{c.detail}</div>
                {c.qui && <div style={{ color: BLEU, fontWeight: 700 }}>Qui agit : {c.qui}</div>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Tuile({ T, libelle, valeur, couleur }) {
  return (
    <div style={{ background: T.surface || T.card, borderRadius: 12, padding: "10px 14px", boxShadow: T.shadowSm }}>
      <div style={{ fontSize: 11.5, fontWeight: 700, color: T.textMuted }}>{libelle}</div>
      <div style={{ fontSize: 22, fontWeight: 900, color: couleur || T.text }}>{valeur}</div>
    </div>
  );
}

export default function PreparationLancement({ T, profil, onRetour, onClient }) {
  const [lecture, setLecture] = useState({ chargement: true, erreur: null, resultats: null });
  const [regroupement, setRegroupement] = useState("aucun");
  const [mes, setMes] = useState(false);
  const [voirHors, setVoirHors] = useState(false);
  const role = profil?.role || null;
  const aujourdhui = aujourdhuiIso();

  const charger = useCallback(() => {
    let actif = true;
    setLecture({ chargement: true, erreur: null, resultats: null });
    chargerPretPortail({ supabase, clientId: null, role }).then(({ erreur, entrees }) => {
      if (!actif) return;
      setLecture(erreur ? { chargement: false, erreur, resultats: null } : { chargement: false, erreur: null, resultats: pretPortailListe({ ...entrees, aujourdhui }) });
    }, (e) => { if (actif) setLecture({ chargement: false, erreur: e?.message || "lecture impossible", resultats: null }); });
    return () => { actif = false; };
  }, [role, aujourdhui]);
  useEffect(() => charger(), [charger]);

  const etat = etatTableau(lecture);
  const tableau = useMemo(() => (lecture.resultats ? preparationLancement(lecture.resultats, {
    regroupement, filtreConseiller: mes ? (nom) => estUtilisateurCourant(nom, profil) : null,
  }) : null), [lecture.resultats, regroupement, mes, profil]);

  const entete = (
    <>
      <FilAriane T={T} elements={[{ libelle: "CRM", onClick: onRetour }, { libelle: "Préparation du lancement" }]} />
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", margin: "6px 0 4px" }}>
        <h2 style={{ margin: 0, fontSize: 20, fontWeight: 900, color: T.text }}>Préparation du lancement du portail client</h2>
        <button type="button" className="inv-btn inv-btn-sm" onClick={charger} disabled={lecture.chargement}>{lecture.chargement ? "Chargement…" : "Actualiser"}</button>
      </div>
      <Discret T={T}>
        Pour chaque client qui a un dossier en cours : ce que le client verrait le jour de son invitation, ce qui manque et qui doit agir.
        Mêmes points que la pastille « Portail client » de la fiche. Rien n'est envoyé au client depuis cette page.
      </Discret>
    </>
  );

  const cadre = (contenu) => <div data-preparation-lancement="oui" style={{ "--crm-bord": T.border }}><style>{CSS}</style>{entete}{contenu}</div>;
  if (etat === "chargement") return cadre(<Discret T={T} style={{ marginTop: 14 }}>Chargement de la préparation du lancement…</Discret>);
  if (etat === "erreur") return cadre(<div style={{ marginTop: 14 }}><Vide T={T} titre="Préparation du lancement illisible" texte={`Impossible de charger les fiches pour le moment (${lecture.erreur}). Ce n'est pas « aucun client » : réessayez avec « Actualiser ».`} /></div>);

  const s = tableau.synthese;
  const synthese = (
    <>
      <div className="prep-synth">
        <Tuile T={T} libelle="Clients concernés" valeur={s.concernes} />
        <Tuile T={T} libelle="Prêts pour le portail" valeur={s.pret} couleur={s.pret ? VERT : T.text} />
        <Tuile T={T} libelle="Pas prêts (au moins un manque)" valeur={s.pasPret} couleur={s.pasPret ? ROUGE : T.text} />
        <Tuile T={T} libelle="À confirmer (aucun manque)" valeur={s.aVerifier} couleur={s.aVerifier ? ORANGE : T.text} />
      </div>
      <div style={{ background: T.surface || T.card, borderRadius: 12, padding: "10px 14px", boxShadow: T.shadowSm, marginBottom: 12 }}>
        <div style={{ fontSize: 13, fontWeight: 800, color: T.text, marginBottom: 6 }}>Clients qui ratent chaque point (sur {s.concernes})</div>
        <div className="prep-points">
          {s.parPoint.map((p) => (
            <div key={p.cle} data-rate-point={p.cle}>
              <span style={{ fontWeight: 700, color: T.text }}>{p.libelle}</span> :{" "}
              <span style={{ color: p.manque ? ROUGE : T.textSub, fontWeight: 700 }}>{p.manque} manque{p.manque > 1 ? "nt" : ""}</span>
              {p.aConfirmer > 0 && <span style={{ color: ORANGE, fontWeight: 700 }}> · {p.aConfirmer} à confirmer</span>}
              {p.illisible > 0 && <span style={{ color: ORANGE, fontWeight: 700 }}> · {p.illisible} non vérifiable{p.illisible > 1 ? "s" : ""}</span>}
            </div>
          ))}
        </div>
        <Discret T={T} style={{ marginTop: 6 }}>
          {s.horsLancement} client{s.horsLancement > 1 ? "s" : ""} hors lancement (aucun dossier ouvert, actif ou en pause), compté{s.horsLancement > 1 ? "s" : ""} à part.{" "}
          {s.horsLancement > 0 && <button type="button" className="inv-btn inv-btn-sm" onClick={() => setVoirHors((v) => !v)} style={{ fontSize: 11.5, padding: "2px 8px" }}>{voirHors ? "Masquer" : "Voir la liste"}</button>}
        </Discret>
        {voirHors && <Discret T={T} style={{ marginTop: 4 }}>{tableau.horsLancement.map((h) => h.nom).join(" · ")}</Discret>}
      </div>
    </>
  );

  if (etat === "vide") return cadre(<>{synthese}<Vide T={T} titre="Aucun client à préparer" texte="Lecture réussie : aucun client n'a de dossier ouvert, actif ou en pause pour le moment." /></>);

  const enTete = (
    <div className="prep-ent" style={{ background: MARQUE.marine800, color: MARQUE.creme }}>
      <span>Client</span><span>Responsable</span>
      {POINTS_PRET.map((p) => <span key={p.cle}>{p.libelle}</span>)}
    </div>
  );
  const bloc = (lignes) => lignes.map((l) => <Ligne key={l.clientId} T={T} l={l} onClient={onClient} />);
  return cadre(
    <>
      {synthese}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
        <button type="button" className={`inv-btn inv-btn-sm ${regroupement === "conseiller" ? "inv-btn-gold" : ""}`} aria-pressed={regroupement === "conseiller"}
          onClick={() => setRegroupement((r) => (r === "conseiller" ? "aucun" : "conseiller"))}>Regrouper par conseiller</button>
        <button type="button" className={`inv-btn inv-btn-sm ${mes ? "inv-btn-gold" : ""}`} aria-pressed={mes} onClick={() => setMes((v) => !v)}>Mes clients</button>
        <span style={{ marginLeft: "auto", fontSize: 12.5, color: T.textMuted }}>
          {tableau.affiches} client{tableau.affiches > 1 ? "s" : ""} · les plus proches d'être prêts en premier
        </span>
      </div>
      <div style={{ background: T.surface || T.card, borderRadius: 12, boxShadow: T.shadowSm, overflow: "hidden" }}>
        {enTete}
        {tableau.affiches === 0 && <Discret T={T} style={{ padding: 12 }}>Aucun client à votre nom parmi les {s.concernes} clients concernés.</Discret>}
        {tableau.groupes
          ? tableau.groupes.map((g) => (
            <section key={g.conseiller}>
              <div style={{ padding: "10px 12px 6px", fontSize: 12, fontWeight: 900, letterSpacing: ".05em", textTransform: "uppercase", color: T.textSub, borderBottom: `1px solid ${T.border}` }}>
                {g.conseiller} · {g.total} client{g.total > 1 ? "s" : ""} · {g.prets} prêt{g.prets > 1 ? "s" : ""}
              </div>
              {bloc(g.lignes)}
            </section>
          ))
          : bloc(tableau.lignes)}
      </div>
      <Discret T={T} style={{ marginTop: 8 }}>
        Survolez une case pour lire le détail, ou « Ce qui manque » pour la liste. « À confirmer » et « Non vérifiable » ne comptent jamais comme faits.
      </Discret>
    </>
  );
}
