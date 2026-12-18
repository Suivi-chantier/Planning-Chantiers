// src/Invest/crm/OngletDossierFiche.jsx — onglet « Dossier » de la fiche client, maquette B (projet
// fiche-client-salesforce, tâche 3). Onglet par défaut de la fiche.
//
// Toutes les missions du client, EMPILÉES (missionsEmpilees) : en cours d'abord, la plus récente en haut, dépliées ;
// puis les archivées, repliées (motif et date de clôture). Chaque mission porte trois blocs repliables :
//   · « Informations de la mission » (informationsMission) — modifiables sur place : crayon ✎ ou clic sur la valeur,
//     Entrée (ou sortie du champ) enregistre aussitôt, Échap annule. Projet, lettre de mission signée le, prochaine
//     action et échéance de l'étape où agir ; le compromis vient du jalon « Compromis signé » (lecture seule) ;
//   · « Financement » (financementMission) — à partir de la phase Achat du chemin : avancement du dossier bancaire,
//     courtier, banques (statut, montants, taux, réponse), accord de principe, offre de prêt, et les jalons « Dossier
//     bancaire » / « Offre de prêt » tels que le module des phases les lit dans ces mêmes lignes. Ajout de banque possible,
//     jamais de suppression (« Retirer » reste dans la mission complète) ;
//   · « Tâches de l'étape » (tachesEtape) — cocher = « faite », décocher = « rouvrir » (même geste que le panneau d'étape) ;
//   · « Étapes et résumé de la mission » (tâche 7, repris de l'ancien onglet Suivi) — replié par défaut, déplié d'office
//     pour la mission mise en avant : champs de la carte de mission (champsOffre2 / champsOffre3) et lecture des étapes
//     sur place (MissionSurPlace : chemin d'étapes, étape ouverte en ligne, mêmes gestes que la mission).
// AUCUN calcul ici (ficheClientVue.mjs) ; écritures : ficheDossierEcriture.js. Donnée absente : « non renseigné ».
import React, { useEffect, useMemo, useRef, useState } from "react";
import { missionsEmpilees, informationsMission, financementMission, tachesEtape, NON_RENSEIGNE } from "./ficheClientVue";
import { enregistrerChampMission, enregistrerTache, enregistrerBanque, enregistrerFinancement } from "./ficheDossierEcriture";
import { STATUTS_BANQUE, STATUTS_DOSSIER as STATUTS_DOSSIER_BANCAIRE, MAX_BANQUES } from "../dossiers/calculFinancement";
import { Discret, Vide, Pastille, ROUGE, ORANGE, GRIS, VERT } from "./ui";
import { etapeCourante } from "../dossiers/parcours";
import MissionSurPlace from "./MissionSurPlace";
import { ChampsMission } from "./FicheUi";

const BLEU = "#1D4ED8";
const CSS = `
  .dos-grille{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:32px}
  .dos-ligne{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:8px 4px;min-width:0}
  .dos-banques{display:grid;grid-template-columns:minmax(0,1.4fr) 150px repeat(3,minmax(0,1fr)) 120px;gap:8px;align-items:center}
  .dos-taches{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 24px}
  .dos-valeur{background:none;border:0;padding:0;font:inherit;text-align:right;cursor:pointer;color:inherit}
  .dos-valeur:hover{text-decoration:underline}
  @media (max-width:900px){.dos-grille,.dos-taches{grid-template-columns:minmax(0,1fr)}.dos-banques{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.dos-banques-tete{display:none!important}}
`;

/** En-tête de bloc repliable (fond gris, ▾ / ▸). */
function Bloc({ T, titre, ouvert, onBasculer, droite, children, data }) {
  return (
    <div data-bloc={data} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, background: T.bg2 || "#F1F5F9", padding: "8px 12px", borderRadius: 6 }}>
        <button type="button" aria-expanded={ouvert} onClick={onBasculer} style={{ background: "none", border: 0, padding: 0, font: "inherit", fontSize: 14, fontWeight: 700, color: T.text, cursor: "pointer", textAlign: "left" }}>
          {ouvert ? "▾" : "▸"} {titre}
        </button>
        {droite}
      </div>
      {ouvert && children}
    </div>
  );
}

/**
 * Valeur modifiable sur place : clic sur la valeur ou sur ✎ → champ ; Entrée ou sortie du champ → enregistrement
 * immédiat (si la valeur a changé) ; Échap → annule. `onEnregistrer(saisie)` renvoie un message d'erreur ou null.
 */
export function ValeurModifiable({ T, texte, renseigne, type = "texte", valeur = "", max, attention, onEnregistrer, libelle, enLigne = false, options = null }) {
  const [edition, setEdition] = useState(false);
  const [saisie, setSaisie] = useState(valeur ?? "");
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const champ = useRef(null);
  useEffect(() => { if (edition && champ.current) champ.current.focus(); }, [edition]);
  const ouvrir = () => { setSaisie(valeur ?? ""); setErreur(""); setEdition(true); };
  // `choisie` : valeur choisie dans une liste (options), enregistrée dès le choix.
  const valider = async (choisie) => {
    if (envoi) return;
    const v = typeof choisie === "string" ? choisie : saisie;
    if (String(v ?? "").trim() === String(valeur ?? "").trim()) { setEdition(false); return; }
    setEnvoi(true);
    const e = await onEnregistrer(v);
    setEnvoi(false);
    if (e) { setErreur(e); return; }
    setEdition(false);
  };
  if (!onEnregistrer) {
    return <span style={{ color: renseigne ? (attention ? ROUGE : T.text) : ORANGE, fontWeight: attention ? 700 : 500, textAlign: enLigne ? "left" : "right" }}>{texte}</span>;
  }
  if (edition && options) {
    // Liste de choix (onglet Profil, tâche 7) : la valeur actuelle hors liste reste proposée (rien n'est perdu).
    const liste = valeur && !options.includes(valeur) ? [valeur, ...options] : options;
    return (
      <span style={{ display: "inline-flex", flexDirection: "column", alignItems: enLigne ? "stretch" : "flex-end", gap: 2, minWidth: 0 }}>
        <select ref={champ} className="inv-sel" aria-label={libelle} value={saisie ?? ""} disabled={envoi}
          onChange={(e) => { setSaisie(e.target.value); valider(e.target.value); }} onBlur={() => { if (!envoi) setEdition(false); }}
          onKeyDown={(e) => { if (e.key === "Escape") { setEdition(false); setErreur(""); } }} style={{ minWidth: 160, maxWidth: "100%" }}>
          {!valeur && <option value="">— choisir —</option>}
          {liste.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
        {erreur && <span role="alert" style={{ fontSize: 11.5, color: ROUGE }}>{erreur}</span>}
      </span>
    );
  }
  if (edition) {
    return (
      <span style={{ display: "inline-flex", flexDirection: "column", alignItems: enLigne ? "stretch" : "flex-end", gap: 2, minWidth: 0 }}>
        <input ref={champ} className="inv-inp" type={type === "date" ? "date" : type === "nombre" ? "text" : "text"} inputMode={type === "nombre" ? "decimal" : undefined}
          aria-label={libelle} value={saisie ?? ""} max={type === "date" ? max : undefined} disabled={envoi}
          onChange={(e) => setSaisie(e.target.value)} onBlur={valider}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); valider(); } if (e.key === "Escape") { setEdition(false); setErreur(""); } }}
          style={{ textAlign: "left", minWidth: type === "date" ? 140 : 160, maxWidth: "100%" }} />
        {erreur && <span role="alert" style={{ fontSize: 11.5, color: ROUGE }}>{erreur}</span>}
      </span>
    );
  }
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", alignItems: enLigne ? "flex-start" : "flex-end", minWidth: 0 }}>
      <button type="button" className="dos-valeur" title={`Modifier : ${libelle}`} onClick={ouvrir}
        style={{ color: renseigne ? (attention ? ROUGE : T.text) : ORANGE, fontWeight: attention ? 700 : 500, textAlign: enLigne ? "left" : "right" }}>
        {texte} <span aria-hidden style={{ color: T.textMuted }}>✎</span>
      </button>
      {erreur && <span role="alert" style={{ fontSize: 11.5, color: ROUGE }}>{erreur}</span>}
    </span>
  );
}

/** Bloc « Informations de la mission ». */
function Informations({ T, info, dossier, etapes, aujourdhui, onChange }) {
  return (
    <div className="dos-grille" style={{ fontSize: 14 }}>
      {info.champs.map((c) => (
        <div key={c.cle} className="dos-ligne" data-champ-mission={c.cle} style={{ borderBottom: `1px solid ${T.rowBorder || T.border}` }}>
          <span style={{ color: T.textSub }} title={c.source ? `Source : ${c.source}` : undefined}>{c.libelle}</span>
          <ValeurModifiable T={T} texte={c.texte} renseigne={c.renseigne} attention={c.attention} libelle={c.libelle}
            type={c.modifiable?.type} valeur={c.modifiable?.valeur ?? ""} max={c.modifiable?.max}
            onEnregistrer={c.modifiable ? async (saisie) => {
              const e = await enregistrerChampMission({ dossier, etapes, champ: c, saisie, aujourdhui });
              if (!e) onChange();
              return e;
            } : null} />
        </div>
      ))}
      {info.raison && <Discret T={T} style={{ gridColumn: "1 / -1", marginTop: 6 }}>{info.raison}</Discret>}
    </div>
  );
}

/** Ligne « libellé : valeur » du financement. */
const Ligne = ({ T, libelle, children, data }) => (
  <div className="dos-ligne" data-financement={data} style={{ borderBottom: `1px solid ${T.rowBorder || T.border}`, fontSize: 14 }}>
    <span style={{ color: T.textSub }}>{libelle}</span><span style={{ textAlign: "right", minWidth: 0 }}>{children}</span>
  </div>
);
const Texte = ({ T, v }) => <span style={{ color: v.renseigne ? T.text : ORANGE }}>{v.texte}</span>;

/** Bloc « Financement ». */
function Financement({ T, f, dossier, profil, aujourdhui, onChange, onOuvrirMission }) {
  const [statut, setStatut] = useState(f.dossierBancaire.statut || "");
  const [transmisLe, setTransmisLe] = useState(f.dossierBancaire.transmisLe || aujourdhui);
  const [nouvelle, setNouvelle] = useState(null);
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const auteur = profil?.nom || profil?.email || null;
  const m = f.modifiable;
  const ecrireFinancement = async (saisie) => {
    setEnvoi(true); setErreur("");
    const e = await enregistrerFinancement({ dossier, saisie, auteur, aujourdhui });
    setEnvoi(false);
    if (e) { setErreur(e); return e; }
    onChange(); return null;
  };
  const ecrireBanque = (b) => async (patch) => {
    const e = await enregistrerBanque({ dossier, existante: b.ligne, patch });
    if (!e) onChange();
    return e;
  };
  const ajouter = async () => {
    setEnvoi(true); setErreur("");
    const e = await enregistrerBanque({ dossier, existante: null, patch: nouvelle });
    setEnvoi(false);
    if (e) { setErreur(e); return; }
    setNouvelle(null); onChange();
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {f.raison && <div data-financement-raison="oui"><Discret T={T}>{f.raison}</Discret></div>}
      <div className="dos-grille">
        <Ligne T={T} libelle="Dossier bancaire" data="dossier_bancaire">
          {m ? (
            <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
              <select className="inv-sel" aria-label="Avancement du dossier bancaire" disabled={envoi} value={statut}
                onChange={(e) => { const v = e.target.value; setStatut(v); if (v && v !== "transmis") ecrireFinancement({ statut: v }); }}>
                {!f.dossierBancaire.statut && <option value="">{NON_RENSEIGNE}</option>}
                {Object.entries(STATUTS_DOSSIER_BANCAIRE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              {statut === "transmis" && f.dossierBancaire.statut !== "transmis" && (
                <>
                  <input className="inv-inp" type="date" aria-label="Date de transmission aux banques" max={aujourdhui} value={transmisLe} onChange={(e) => setTransmisLe(e.target.value)} />
                  <button type="button" className="inv-btn inv-btn-sm" disabled={envoi} onClick={() => ecrireFinancement({ statut: "transmis", transmisLe })}>Enregistrer</button>
                </>
              )}
            </span>
          ) : <Texte T={T} v={{ renseigne: !!f.dossierBancaire.statut, texte: f.dossierBancaire.texte }} />}
        </Ligne>
        <Ligne T={T} libelle="Transmis aux banques le" data="transmis_le">
          <span style={{ color: f.dossierBancaire.transmisLe ? T.text : ORANGE }}>{f.dossierBancaire.transmisLe ? f.dossierBancaire.transmisLe.split("-").reverse().join("/") : NON_RENSEIGNE}</span>
        </Ligne>
        <Ligne T={T} libelle="Courtier" data="courtier">
          <ValeurModifiable T={T} texte={f.courtier.texte} renseigne={f.courtier.renseigne} libelle="Courtier" valeur={f.courtier.valeur ?? ""}
            onEnregistrer={m ? (saisie) => ecrireFinancement({ courtier: saisie }) : null} />
          {f.courtier.suggestion && (
            <span style={{ display: "block", fontSize: 12, color: T.textMuted }} title={`Source : ${f.courtier.suggestion.source}`}>
              {f.courtier.suggestion.texte}
              {m && <button type="button" className="inv-btn inv-btn-sm" style={{ marginLeft: 6 }} disabled={envoi} onClick={() => ecrireFinancement({ courtier: f.courtier.suggestion.valeur })}>Reprendre</button>}
            </span>
          )}
        </Ligne>
        <Ligne T={T} libelle="Accord de principe" data="accord_principe"><Texte T={T} v={f.accordPrincipe} /></Ligne>
        <Ligne T={T} libelle="Offre de prêt" data="offre_pret"><Texte T={T} v={f.offrePret} /></Ligne>
        <Ligne T={T} libelle="Jalons" data="jalons">
          {f.jalons.map((j) => (
            <span key={j.cle} data-jalon-financement={j.cle} title={j.source ? `Source : ${j.source}` : undefined}
              style={{ display: "block", color: j.fait ? VERT : j.etat === "inconnu" ? ORANGE : T.textSub, fontWeight: j.fait ? 700 : 500 }}>
              {j.fait ? "✓" : "○"} {j.libelle} : {j.texte}
            </span>
          ))}
        </Ligne>
      </div>
      {f.dossierBancaire.auteur && <Discret T={T}>Dernière modification du financement : {f.dossierBancaire.auteur}{f.dossierBancaire.modifieLe ? ` le ${f.dossierBancaire.modifieLe.split("-").reverse().join("/")}` : ""}</Discret>}

      <div style={{ display: "flex", flexDirection: "column", fontSize: 14 }}>
        <div className="dos-banques dos-banques-tete" style={{ padding: "8px 4px", fontSize: 12, fontWeight: 600, color: T.textSub, borderBottom: `1px solid ${T.border}` }}>
          <span>Banque</span><span>Statut</span><span>Demandé</span><span>Accordé</span><span>Taux</span><span>Réponse le</span>
        </div>
        {f.banques.length === 0 && <Discret T={T} style={{ padding: "8px 4px" }}>Aucune banque consultée : {NON_RENSEIGNE}.</Discret>}
        {f.banques.map((b) => (
          <div key={b.id} className="dos-banques" data-banque={b.id} style={{ padding: "8px 4px", borderBottom: `1px solid ${T.rowBorder || T.border}` }}>
            <ValeurModifiable T={T} enLigne texte={b.banque} renseigne libelle="Banque" valeur={b.ligne.banque ?? ""} onEnregistrer={m ? (v) => ecrireBanque(b)({ banque: v }) : null} />
            {m ? (
              <select className="inv-sel" aria-label={`Statut : ${b.banque}`} value={b.statut} onChange={(e) => ecrireBanque(b)({ statut: e.target.value }).then((er) => er && setErreur(er))}
                style={{ color: b.refus ? ROUGE : BLEU, fontWeight: 600 }}>
                {Object.entries(STATUTS_BANQUE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            ) : <span style={{ color: b.refus ? ROUGE : BLEU, fontWeight: 600 }}>{b.statutLibelle}</span>}
            {[["montant_demande", "Montant demandé (€)"], ["montant_accorde", "Montant accordé (€)"], ["taux_pct", "Taux (%)"]].map(([cle, lib]) => {
              const brut = b.ligne[cle];
              const t = brut == null || brut === "" ? NON_RENSEIGNE : cle === "taux_pct" ? b.tauxTexte : `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(Number(brut))} €`;
              return <ValeurModifiable key={cle} T={T} enLigne texte={t} renseigne={!(brut == null || brut === "")} type="nombre" libelle={`${lib} : ${b.banque}`}
                valeur={brut == null ? "" : String(brut).replace(".", ",")} onEnregistrer={m ? (v) => ecrireBanque(b)({ [cle]: v }) : null} />;
            })}
            <ValeurModifiable T={T} enLigne type="date" max={aujourdhui} texte={b.ligne.reponse_le ? String(b.ligne.reponse_le).slice(0, 10).split("-").reverse().join("/") : NON_RENSEIGNE}
              renseigne={!!b.ligne.reponse_le} libelle={`Réponse le : ${b.banque}`} valeur={b.ligne.reponse_le ? String(b.ligne.reponse_le).slice(0, 10) : ""}
              onEnregistrer={m ? (v) => ecrireBanque(b)({ reponse_le: v }) : null} />
          </div>
        ))}
        {nouvelle && (
          <div className="dos-banques" style={{ padding: "8px 4px", borderBottom: `1px solid ${T.rowBorder || T.border}` }}>
            <input className="inv-inp" aria-label="Nouvelle banque : nom" placeholder="Banque" value={nouvelle.banque} onChange={(e) => setNouvelle({ ...nouvelle, banque: e.target.value })} style={{ textAlign: "left" }} />
            <select className="inv-sel" aria-label="Nouvelle banque : statut" value={nouvelle.statut} onChange={(e) => setNouvelle({ ...nouvelle, statut: e.target.value })}>
              {Object.entries(STATUTS_BANQUE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <input className="inv-inp" inputMode="decimal" aria-label="Nouvelle banque : montant demandé" placeholder="Demandé (€)" value={nouvelle.montant_demande} onChange={(e) => setNouvelle({ ...nouvelle, montant_demande: e.target.value })} />
            <span />
            <span />
            <span style={{ display: "flex", gap: 4 }}>
              <button type="button" className="inv-btn inv-btn-blue inv-btn-sm" disabled={envoi} onClick={ajouter}>Ajouter</button>
              <button type="button" className="inv-btn inv-btn-sm" onClick={() => setNouvelle(null)}>Annuler</button>
            </span>
          </div>
        )}
      </div>
      {erreur && <div role="alert" style={{ fontSize: 12.5, color: ROUGE }}>{erreur}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {m && !nouvelle && f.banques.length < MAX_BANQUES && <button type="button" className="inv-btn inv-btn-sm" onClick={() => setNouvelle({ banque: "", statut: "a_consulter", montant_demande: "" })}>＋ Nouvelle banque</button>}
        <button type="button" className="inv-btn inv-btn-sm" onClick={onOuvrirMission} title="Plan de financement, conditions, garanties, assurance, notes : onglet Financement de la mission">Saisie détaillée dans la mission →</button>
      </div>
    </div>
  );
}

/** Bloc « Tâches de l'étape ». */
function Taches({ T, t, onChange }) {
  const [erreurs, setErreurs] = useState({});
  const [occupee, setOccupee] = useState(null);
  const basculer = async (x) => {
    if (!x.geste) return;
    setOccupee(x.id); setErreurs((p) => ({ ...p, [x.id]: "" }));
    const e = await enregistrerTache({ tache: x.ligne, geste: x.geste });
    setOccupee(null);
    if (e) { setErreurs((p) => ({ ...p, [x.id]: e })); return; }
    onChange();
  };
  if (!t.taches.length) return <Discret T={T}>{t.texte}{t.autresOuvertes ? ` · ${t.autresOuvertes} tâche(s) ouverte(s) sur d'autres étapes de la mission` : ""}</Discret>;
  return (
    <>
      <div className="dos-taches" style={{ fontSize: 14 }}>
        {t.taches.map((x) => (
          <label key={x.id} data-tache={x.id} style={{ display: "flex", gap: 8, alignItems: "flex-start", color: x.nonConcernee ? T.textMuted : T.text, textDecoration: x.nonConcernee ? "line-through" : "none" }}>
            <input type="checkbox" style={{ width: "auto", marginTop: 3 }} checked={x.faite} disabled={!x.geste || occupee === x.id || x.nonConcernee} onChange={() => basculer(x)} />
            <span style={{ minWidth: 0 }}>
              {x.titre}
              {x.echeance && <span style={{ fontSize: 12, color: x.enRetard ? ROUGE : T.textMuted }}> · {x.echeance.split("-").reverse().join("/")}{x.enRetard ? " (en retard)" : ""}</span>}
              {x.nonConcernee && <span style={{ fontSize: 12 }}> · non concernée</span>}
              {erreurs[x.id] && <span role="alert" style={{ display: "block", fontSize: 11.5, color: ROUGE, textDecoration: "none" }}>{erreurs[x.id]}</span>}
            </span>
          </label>
        ))}
      </div>
      {t.autresOuvertes > 0 && <Discret T={T}>{t.autresOuvertes} tâche(s) ouverte(s) sur d'autres étapes de la mission.</Discret>}
    </>
  );
}

/** Une mission de la pile. */
function Mission({ T, m, dossier, donnees, phases, profil, aujourdhui, enAvant, carte = null, onChange, onOuvrirMission }) {
  const [ouverte, setOuverte] = useState(m.depliee || enAvant);
  const [blocs, setBlocs] = useState({ infos: true, financement: true, taches: true, etapes: !!enAvant });
  // Étape ouverte sous le chemin : l'étape en cours de la mission (etapeCourante, même fonction que le chemin), sinon aucune.
  const [etapeLue, setEtapeLue] = useState(() => (enAvant ? etapeCourante((donnees.etapes || []).filter((e) => e.dossier_id === m.dossierId))?.etape ?? null : null));
  const ref = useRef(null);
  useEffect(() => { if (enAvant && ref.current?.scrollIntoView) ref.current.scrollIntoView({ behavior: "smooth", block: "start" }); }, [enAvant]);
  const info = useMemo(() => informationsMission({ dossier, etapes: donnees.etapes, taches: donnees.taches, utilisateurs: donnees.utilisateurs, phases }, aujourdhui), [dossier, donnees, phases, aujourdhui]);
  const fin = useMemo(() => financementMission({ dossier, phases }), [dossier, phases]);
  const taches = useMemo(() => tachesEtape({ dossier, etapes: donnees.etapes, taches: donnees.taches, utilisateurs: donnees.utilisateurs }, aujourdhui), [dossier, donnees, aujourdhui]);
  const bascule = (k) => () => setBlocs((b) => ({ ...b, [k]: !b[k] }));
  const sousTitre = m.enCours
    ? [m.statutLibelle, m.decalage?.decale ? "décalé" : null, m.date ? `ouverte le ${m.date.split("-").reverse().join("/")}` : null].filter(Boolean).join(" · ")
    : [m.statutLibelle, m.dateClotureLibelle || (m.dateCloture ? `close le ${m.dateCloture.split("-").reverse().join("/")}` : "date de clôture non renseignée"), `motif : ${m.motif || NON_RENSEIGNE}`].filter(Boolean).join(" · ");
  return (
    <div ref={ref} data-mission-dossier={m.dossierId} data-mission-en-cours={m.enCours ? "oui" : "non"} style={{ scrollMarginTop: 12, border: `1px solid ${enAvant ? BLEU : T.border}`, borderRadius: 8, background: T.surface || T.card }}>
      <button type="button" aria-expanded={ouverte} onClick={() => setOuverte((v) => !v)}
        style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "10px 14px", background: "none", border: 0, cursor: "pointer", font: "inherit", textAlign: "left" }}>
        <span style={{ fontSize: 14.5, fontWeight: 800, color: T.text, minWidth: 0 }}>
          {ouverte ? "▾" : "▸"} Mission {m.reference}{m.libelle ? ` · ${m.libelle}` : ""}
        </span>
        <span style={{ fontSize: 12.5, color: T.textMuted, flexShrink: 0 }}>
          {m.enCours ? <Pastille couleur={BLEU}>en cours</Pastille> : <Pastille couleur={GRIS}>archivée</Pastille>} {sousTitre}
        </span>
      </button>
      {ouverte && (
        <div style={{ padding: "4px 14px 16px", display: "flex", flexDirection: "column", gap: 16 }}>
          <Bloc T={T} data="informations" titre="Informations de la mission" ouvert={blocs.infos} onBasculer={bascule("infos")}>
            <Informations T={T} info={info} dossier={dossier} etapes={donnees.etapes} aujourdhui={aujourdhui} onChange={onChange} />
          </Bloc>
          {fin.visible ? (
            <Bloc T={T} data="financement" titre={`Financement (${fin.banques.length})`} ouvert={blocs.financement} onBasculer={bascule("financement")}>
              <Financement key={`${fin.dossierBancaire.statut}|${fin.dossierBancaire.transmisLe}`} T={T} f={fin} dossier={dossier} profil={profil} aujourdhui={aujourdhui}
                onChange={onChange} onOuvrirMission={() => onOuvrirMission(m.dossierId)} />
            </Bloc>
          ) : <div data-financement-masque="oui"><Discret T={T}>Financement : {fin.raison}.</Discret></div>}
          <Bloc T={T} data="taches" titre={`Tâches de l'étape${taches.etape ? ` « ${taches.etape.libelle} »` : ""}${taches.total ? ` (${taches.faites}/${taches.total})` : ""}`}
            ouvert={blocs.taches} onBasculer={bascule("taches")}>
            <Taches T={T} t={taches} onChange={onChange} />
          </Bloc>
          <Bloc T={T} data="etapes" titre="Étapes et résumé de la mission" ouvert={blocs.etapes} onBasculer={bascule("etapes")}>
            <div data-mission-lue={m.dossierId}>
              {carte?.champs?.length ? <div style={{ marginBottom: 12 }}><ChampsMission T={T} champs={carte.champs} /></div> : null}
              {carte?.blocages?.length ? <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>{carte.blocages.map((b) => <Pastille key={b.etape} couleur={ROUGE}>Bloquée : {b.etape}</Pastille>)}</div> : null}
              <MissionSurPlace T={T} dossier={{ id: m.dossierId, reference: m.reference, enCours: m.enCours }} etapes={donnees.etapes || []} utilisateurs={donnees.utilisateurs || []}
                taches={donnees.taches || []} profil={profil} etape={etapeLue} onEtape={(cle) => setEtapeLue((x) => (x === cle ? null : cle))} onChange={() => onChange()} />
            </div>
          </Bloc>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button type="button" className="inv-btn inv-btn-blue inv-btn-sm" onClick={() => onOuvrirMission(m.dossierId)}>Voir la mission complète →</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function OngletDossierFiche({ T, donnees, phases, profil, aujourdhui, missionEnAvant = null, illisible = false, cartes = [], onChange, onOuvrirMission, onNouvelleMission }) {
  const pile = useMemo(() => missionsEmpilees(donnees.dossiers, aujourdhui), [donnees.dossiers, aujourdhui]);
  if (illisible) return <Vide T={T} compact titre="Missions illisibles" texte="les missions du client n'ont pas pu être lues" />;
  return (
    <div data-onglet-dossier="oui" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <style>{CSS}</style>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <Discret T={T}>{pile.length ? `${pile.filter((m) => m.enCours).length} mission(s) en cours · ${pile.filter((m) => !m.enCours).length} archivée(s)` : "Aucune mission pour ce client."}</Discret>
        <button type="button" className="inv-btn inv-btn-sm" onClick={onNouvelleMission}>＋ Nouvelle mission</button>
      </div>
      {pile.map((m) => (
        <Mission key={m.dossierId} T={T} m={m} dossier={donnees.dossiers.find((d) => d.id === m.dossierId)} donnees={donnees} phases={phases} profil={profil}
          aujourdhui={aujourdhui} enAvant={m.dossierId === missionEnAvant} carte={(cartes || []).find((c) => c.dossierId === m.dossierId) ?? null}
          onChange={onChange} onOuvrirMission={onOuvrirMission} />
      ))}
    </div>
  );
}
