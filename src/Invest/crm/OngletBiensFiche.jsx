// src/Invest/crm/OngletBiensFiche.jsx — onglet « Biens » de la fiche client, maquette B (projet fiche-client-salesforce,
// tâche 5). Les biens proposés au client (invest_propositions + bien du Stock), regroupés par statut de la recherche
// (À analyser · Proposé · Visite prévue · Visité · Retenu · Refusé), filtrables. Pour chacun : adresse, prix, rentabilité
// lue dans le Stock (jamais recalculée), date de proposition, date de visite, avis du client, raison du refus,
// commentaire du conseiller et réponse du client dans son espace (même composant que « Propositions envoyées »).
// Modifications sur place : statut (« Visité » avec sa date : le jalon « Visites » se coche par le module des phases,
// relu après l'enregistrement), avis du client (clic ou ✎, comme l'onglet Dossier), raison du refus (motif de la liste
// partagée avec l'espace client). Pas de suppression. AUCUN calcul ici (ficheBiensVue.mjs) ; écriture : la fonction
// partagée avec l'onglet « Recherche & biens » de la mission (propositionsEcriture.js).
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../supabase";
import { biensFiche, filtrerGroupes, preparerStatutFiche, preparerAvisClient, preparerRaisonRefus, ORDRE_STATUTS_FICHE, STATUTS_BIEN_MISSION } from "./ficheBiensVue";
import { ecrireProposition } from "../dossiers/propositionsEcriture";
import { MOTIFS_ECART, PRECISION_MAX, TEXTES_MONTRER } from "../dossiers/biensMontresVue";
import { chargerEnvoisClient } from "../opportunites/envoiClientSupabase.js";
import LigneReponseClient from "../opportunites/LigneReponseClient.jsx";
import { ValeurModifiable } from "./OngletDossierFiche";
import { Discret, Vide, Pastille, ROUGE, ORANGE, GRIS, VERT, BLEU } from "./ui";

const COULEUR_STATUT = { a_analyser: ORANGE, propose: GRIS, visite_prevue: BLEU, visite: BLEU, retenu: VERT, refuse: ROUGE };
const CSS = `
  .biens-grille{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px 24px}
  .biens-ligne{display:flex;justify-content:space-between;gap:10px;padding:5px 0;min-width:0;font-size:13.5px}
  @media (max-width:900px){.biens-grille{grid-template-columns:minmax(0,1fr)}}
`;

/** « libellé : valeur » ; une valeur absente est en orange (« non renseigné »). */
const Info = ({ T, libelle, texte, renseigne = true, data }) => (
  <div className="biens-ligne" data-info-bien={data} style={{ borderBottom: `1px solid ${T.rowBorder || T.border}` }}>
    <span style={{ color: T.textSub }}>{libelle}</span>
    <span style={{ color: renseigne ? T.text : ORANGE, fontWeight: 500, textAlign: "right" }}>{texte}</span>
  </div>
);

/** Choix du motif d'un refus (liste partagée avec l'espace client) + précision lue par le client. */
function EditeurRaison({ T, valeur, onChange, obligatoire }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
      <select className="inv-sel" value={valeur.motif} aria-label="Raison du refus" onChange={(e) => onChange({ ...valeur, motif: e.target.value })}>
        <option value="">{obligatoire ? "Choisir la raison du refus (obligatoire : bien montré au client)…" : "Raison du refus (facultative)…"}</option>
        {MOTIFS_ECART.map(([cle, lib]) => <option key={cle} value={cle}>{lib}</option>)}
      </select>
      <input className="inv-inp" maxLength={PRECISION_MAX} value={valeur.precision} placeholder="Précision (facultative, sauf « Autre raison »)"
        aria-label="Précision de la raison du refus" onChange={(e) => onChange({ ...valeur, precision: e.target.value })} />
      <Discret T={T}>{TEXTES_MONTRER.precisionAide} Ne citez ni vendeur, ni agence, ni honoraires, ni négociation, ni lien.</Discret>
    </div>
  );
}

/** Changement de statut : liste ; « Visité » demande la date (aujourd'hui par défaut), « Refusé » propose la raison. */
function ChangerStatut({ T, l, retenuActuel, aujourdhui, onEnregistre }) {
  const [statut, setStatut] = useState("");
  const [date, setDate] = useState(l.visiteLe || aujourdhui);
  const [raison, setRaison] = useState({ motif: l.motifEcart || "", precision: l.motifPrecision || "" });
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [motifObligatoire, setMotifObligatoire] = useState(false);
  const annuler = () => { setStatut(""); setErreur(""); setMotifObligatoire(false); };
  const enregistrer = async (choix = statut) => {
    const p = preparerStatutFiche({ ligne: l, statut: choix, visiteLe: choix === "visite" ? date : null, motif: choix === "refuse" ? raison : null, retenuActuel, jour: aujourdhui });
    if (p.demandeMotif) { setMotifObligatoire(true); setErreur(TEXTES_MONTRER.motifRequis); return; }
    if (p.erreur) { setErreur(p.erreur); return; }
    if (p.retenuPrecedentId && !window.confirm(`Un seul bien peut être le bien retenu.\n\n« ${retenuActuel.titre} » repasse « à analyser » (il reste dans la liste). Retenir « ${l.titre} » ?`)) return;
    setEnvoi(true);
    const e = await ecrireProposition({ propositionId: l.propositionId, valeurs: p.valeurs, retenuPrecedentId: p.retenuPrecedentId });
    setEnvoi(false);
    if (e) { setErreur(e); return; }
    annuler();
    onEnregistre(`Bien « ${l.titre} » : ${STATUTS_BIEN_MISSION[choix].toLowerCase()}.`);
  };
  const choisir = (s) => {
    setErreur(""); setMotifObligatoire(false);
    if (!s) { annuler(); return; }
    setStatut(s);
    // Statuts sans complément : enregistrement immédiat (comme une valeur modifiée sur place).
    if (s !== "visite" && s !== "refuse") enregistrer(s);
  };
  return (
    <div data-changer-statut={l.propositionId} style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <select className="inv-sel" value={statut} disabled={envoi} aria-label={`Statut du bien ${l.titre}`} onChange={(e) => choisir(e.target.value)}>
          <option value="">Changer le statut…</option>
          {ORDRE_STATUTS_FICHE.filter((s) => s !== l.statut || s === "visite").map((s) => (
            <option key={s} value={s}>{s === l.statut ? `${STATUTS_BIEN_MISSION[s]} (modifier la date)` : STATUTS_BIEN_MISSION[s]}</option>
          ))}
        </select>
        {statut === "visite" && (
          <label style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 13 }}>Visité le
            <input className="inv-inp" type="date" value={date} max={aujourdhui} onChange={(e) => setDate(e.target.value)} aria-label="Date de la visite" />
          </label>
        )}
        {(statut === "visite" || statut === "refuse") && (
          <>
            <button className="inv-btn inv-btn-blue inv-btn-sm" disabled={envoi} onClick={() => enregistrer()}>Enregistrer</button>
            <button className="inv-btn inv-btn-sm" disabled={envoi} onClick={annuler}>Annuler</button>
          </>
        )}
      </div>
      {statut === "refuse" && <EditeurRaison T={T} valeur={raison} onChange={setRaison} obligatoire={motifObligatoire || (l.montrerClient && !l.motifEcart)} />}
      {erreur && <span role="alert" style={{ fontSize: 12, color: ROUGE, fontWeight: 700 }}>{erreur}</span>}
    </div>
  );
}

/** Raison du refus d'un bien refusé : lecture, puis « Modifier » ouvre la liste des motifs. */
function RaisonRefus({ T, l, onEnregistre }) {
  const [edition, setEdition] = useState(null);
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const valider = async () => {
    const p = preparerRaisonRefus(l, edition);
    if (p.erreur) { setErreur(p.erreur); return; }
    setEnvoi(true);
    const e = await ecrireProposition({ propositionId: l.propositionId, valeurs: p.valeurs });
    setEnvoi(false);
    if (e) { setErreur(e); return; }
    setEdition(null); setErreur("");
    onEnregistre("Raison du refus enregistrée.");
  };
  return (
    <div data-raison-refus={l.propositionId} style={{ fontSize: 13.5, marginTop: 6 }}>
      <span style={{ color: T.textSub }}>Raison du refus : </span>
      <b style={{ color: l.renseigne.raisonRefus ? T.text : ORANGE, fontWeight: l.renseigne.raisonRefus ? 600 : 500 }}>{l.textes.raisonRefus}</b>
      {!edition && <button type="button" className="inv-btn inv-btn-sm" style={{ marginLeft: 8 }} onClick={() => { setErreur(""); setEdition({ motif: l.motifEcart || "", precision: l.motifPrecision || "" }); }}>{l.renseigne.raisonRefus ? "Modifier" : "Ajouter"}</button>}
      {edition && (
        <>
          <EditeurRaison T={T} valeur={edition} onChange={setEdition} obligatoire />
          <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
            <button className="inv-btn inv-btn-blue inv-btn-sm" disabled={envoi} onClick={valider}>Enregistrer</button>
            <button className="inv-btn inv-btn-sm" disabled={envoi} onClick={() => { setEdition(null); setErreur(""); }}>Annuler</button>
          </div>
        </>
      )}
      {erreur && <div role="alert" style={{ fontSize: 12, color: ROUGE, fontWeight: 700 }}>{erreur}</div>}
    </div>
  );
}

/** Réponse du client dans son espace pour ce bien. */
function ReponsePortail({ T, r }) {
  if (r.etat === "envoi") return <LigneReponseClient T={T} envoi={r.envoi} />;
  const texte = { aucun: "aucune proposition envoyée dans son espace pour ce bien", illisible: "lecture impossible", indisponible: "pas encore disponible", chargement: "lecture…" }[r.etat];
  return <span style={{ color: r.etat === "illisible" ? ROUGE : T.textMuted }}>{texte}</span>;
}

function CarteBien({ T, l, retenuActuel, aujourdhui, onEnregistre }) {
  return (
    <div data-bien-fiche={l.propositionId} data-statut={l.statut} style={{ border: `1px solid ${T.border}`, borderRadius: 8, padding: "10px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: T.text }}>{l.titre}</div>
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 3 }}>
            <Pastille couleur={COULEUR_STATUT[l.statut]}>{l.libelleStatut}</Pastille>
            {l.statutBrut && STATUTS_BIEN_MISSION[l.statut].toLowerCase() !== l.statutBrut.toLowerCase() && <span style={{ fontSize: 11.5, color: T.textMuted }}>(noté « {l.statutBrut} »)</span>}
            {l.montrerClient && <Pastille couleur={BLEU}>Visible par le client</Pastille>}
          </div>
        </div>
        <ChangerStatut key={`${l.propositionId}-${l.statut}-${l.visiteLe || ""}`} T={T} l={l} retenuActuel={retenuActuel} aujourdhui={aujourdhui} onEnregistre={onEnregistre} />
      </div>
      <div className="biens-grille">
        <Info T={T} data="prix" libelle="Prix" texte={l.textes.prix} renseigne={l.renseigne.prix} />
        <Info T={T} data="rentabilite" libelle="Rentabilité" texte={l.textes.rentabilite} renseigne={l.renseigne.rentabilite} />
        <Info T={T} data="mission" libelle="Mission" texte={l.mission} />
        <Info T={T} data="proposition" libelle="Proposé le" texte={l.textes.dateProposition} renseigne={l.renseigne.dateProposition} />
        <Info T={T} data="visite" libelle="Visité le" texte={l.textes.dateVisite} renseigne={l.renseigne.dateVisite} />
        {l.textes.cashflow && <Info T={T} data="cashflow" libelle="Cash-flow" texte={l.textes.cashflow} />}
      </div>
      <div data-avis-client={l.propositionId} style={{ display: "flex", gap: 8, alignItems: "baseline", fontSize: 13.5, flexWrap: "wrap" }}>
        <span style={{ color: T.textSub }}>Avis du client :</span>
        <ValeurModifiable T={T} enLigne texte={l.textes.avisClient} renseigne={l.renseigne.avisClient} valeur={l.avisClient ?? ""} libelle="Avis du client"
          onEnregistrer={async (saisie) => {
            const p = preparerAvisClient(saisie);
            if (p.erreur) return p.erreur;
            const e = await ecrireProposition({ propositionId: l.propositionId, valeurs: p.valeurs });
            if (!e) onEnregistre("Avis du client enregistré.");
            return e;
          }} />
      </div>
      {l.statut === "refuse" && <RaisonRefus T={T} l={l} onEnregistre={onEnregistre} />}
      <div style={{ fontSize: 13.5 }}>
        <span style={{ color: T.textSub }}>Commentaire du conseiller : </span>
        <span style={{ color: l.renseigne.commentaire ? T.text : ORANGE, whiteSpace: "pre-wrap" }}>{l.textes.commentaire}</span>
      </div>
      <div style={{ fontSize: 13.5 }} data-reponse-portail={l.reponsePortail.etat}>
        <span style={{ color: T.textSub }}>Réponse dans son espace : </span><ReponsePortail T={T} r={l.reponsePortail} />
      </div>
    </div>
  );
}

export default function OngletBiensFiche({ T, clientId, dossiers, aujourdhui, rev = 0, onChange }) {
  const [propositions, setPropositions] = useState(undefined); // undefined = chargement ; null = lecture impossible
  const [lectureEnvois, setLectureEnvois] = useState({ etat: "chargement" });
  const [opportunites, setOpportunites] = useState([]);
  const [filtre, setFiltre] = useState("tous");
  const [message, setMessage] = useState("");
  const [tour, setTour] = useState(0);

  const charger = useCallback(async () => {
    const [rp, envois] = await Promise.all([
      supabase.from("invest_propositions").select("*, bien:invest_biens(*)").eq("client_id", clientId).order("created_at", { ascending: false }),
      chargerEnvoisClient(supabase, clientId).catch(() => ({ etat: "erreur" })),
    ]);
    setPropositions(rp.error ? null : rp.data || []);
    const ids = envois.etat === "pret" ? [...new Set((envois.envois || []).map((e) => e.opportunite_id).filter(Boolean))] : [];
    if (ids.length) {
      const ro = await supabase.from("invest_opportunites").select("id,bien_id").in("id", ids);
      setOpportunites(ro.error ? null : ro.data || []);
    } else setOpportunites([]);
    setLectureEnvois(envois);
  }, [clientId]);
  useEffect(() => { charger(); }, [charger, rev, tour]);

  const vue = useMemo(() => (propositions === undefined ? null : biensFiche({ propositions, dossiers, lectureEnvois, opportunites })), [propositions, dossiers, lectureEnvois, opportunites]);
  // Après chaque enregistrement : l'onglet ET la fiche sont relus (le jalon « Visites » est relu par le chargement des phases).
  const onEnregistre = (texte) => { setMessage(texte); setTour((n) => n + 1); onChange?.(); };

  if (!vue) return <Discret T={T}>Lecture des biens proposés…</Discret>;
  if (vue.etat === "illisible") return <Discret T={T} style={{ color: ROUGE }}>Biens proposés : lecture impossible pour le moment. Rechargez la fiche ou réessayez plus tard.</Discret>;
  if (vue.etat === "vide") return <Vide T={T} titre="Aucun bien proposé à ce client" texte="Les biens se proposent depuis la mission (onglet « Recherche & biens »)." />;

  const retenuActuel = vue.groupes.find((g) => g.statut === "retenu")?.lignes[0] ?? null;
  const groupes = filtrerGroupes(vue, filtre);
  return (
    <div data-onglet-biens style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <style>{CSS}</style>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }} role="group" aria-label="Filtrer par statut">
        <button className={`inv-btn inv-btn-sm${filtre === "tous" ? " inv-btn-blue" : ""}`} onClick={() => setFiltre("tous")}>Tous · {vue.total}</button>
        {ORDRE_STATUTS_FICHE.map((s) => (
          <button key={s} className={`inv-btn inv-btn-sm${filtre === s ? " inv-btn-blue" : ""}`} disabled={!vue.compteurs[s]} onClick={() => setFiltre(s)}>
            {STATUTS_BIEN_MISSION[s]} · {vue.compteurs[s]}
          </button>
        ))}
      </div>
      {message && <Discret T={T} style={{ color: VERT, fontWeight: 700 }}>{message}</Discret>}
      {groupes.map((g) => (
        <section key={g.statut} data-groupe-biens={g.statut} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: T.text, background: T.bg2 || "#F1F5F9", padding: "8px 12px", borderRadius: 6 }}>{g.libelle} · {g.lignes.length}</div>
          {g.lignes.map((l) => <CarteBien key={l.propositionId} T={T} l={l} retenuActuel={retenuActuel} aujourdhui={aujourdhui} onEnregistre={onEnregistre} />)}
        </section>
      ))}
      {groupes.length === 0 && <Discret T={T}>Aucun bien avec ce statut.</Discret>}
    </div>
  );
}
