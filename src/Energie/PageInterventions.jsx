// src/Energie/PageInterventions.jsx — page « Interventions » de l'espace
// Profero Énergie (projet Pôle Énergie, tâche 1.3a).
//
// Liste de toutes les interventions sur le parc (la plus récente d'abord),
// filtre « À valider » et filtre par type ; boutons Valider / Rejeter pour le
// bureau (jamais pour un ouvrier ; la base refuse aussi). Une intervention
// « saisie » est signalée « en attente de validation » : elle ne compte ni
// dans les cumuls de fluide ni dans le prochain contrôle d'étanchéité tant
// qu'elle n'est pas validée. La saisie d'une intervention se fait depuis la
// page « Parc » (bouton « Interventions » d'un équipement).
//
// Page propre à l'espace Énergie (src/Energie/pagesEnergie.mjs) : jamais
// affichée dans Rénovation. Calculs : interventions.mjs ; lecture / écriture :
// interventionsDonnees.js.
//
// Pôle Énergie, tâche 4.2 : sous chaque entretien, l'attestation d'entretien
// (délai de 15 jours, PDF, envoi au client) — BlocAttestationEntretien.jsx.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Wrench, AlertTriangle } from "lucide-react";
import { Icon } from "../ui";
import { FONT, RADIUS, getBranchAccent } from "../constants";
import { filtrerInterventions, nombreAValider, cumulsParFluide, libelleTypeIntervention, libelleEquipement, TYPES_INTERVENTION } from "./interventions.js";
import { dateFr, nombreFr } from "./parcEquipements.js";
import { chargerInterventions } from "./interventionsDonnees.js";
import { chargerEquipements } from "./parcEquipementsDonnees.js";
import { StatutIntervention, DetailIntervention, ActionsValidation } from "./BlocInterventions.jsx";
import BlocAttestationEntretien from "./BlocAttestationEntretien.jsx";
import { chargerEnvoisAttestations, chargerContactsClients } from "./attestationEntretienDonnees.js";
import { chargerDocuments } from "./coffreEntrepriseDonnees.js";
import { dateDuJour } from "../Renovation/dateDuJour.js";

export const TITRE_PAGE_INTERVENTIONS = "Interventions";

export default function PageInterventions({ T, profil = null, chantiers = [] }) {
  const acc = getBranchAccent("energie");
  const auteur = profil?.nom || profil?.email || null;
  const peutValider = !!profil && String(profil.role || "").toLowerCase() !== "ouvrier";
  const [liste, setListe] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [equipements, setEquipements] = useState({ liste: [], erreur: null });
  const [filtres, setFiltres] = useState({ aValider: false, type: "" });
  const [attestations, setAttestations] = useState({ envois: [], erreur: null, contacts: null, coffre: null });
  const aujourdhui = dateDuJour();

  const rechargerEnvois = useCallback(async () => {
    const a = await chargerEnvoisAttestations();
    setAttestations((x) => ({ ...x, envois: a.liste, erreur: a.erreur }));
  }, []);
  const recharger = useCallback(async () => {
    const [i, e, a, c] = await Promise.all([chargerInterventions(), chargerEquipements(), chargerEnvoisAttestations(), chargerDocuments()]);
    setListe(i.liste); setErreur(i.erreur);
    setEquipements({ liste: e.liste || [], erreur: e.erreur });
    const contacts = await chargerContactsClients(e.liste || []);
    setAttestations({ envois: a.liste, erreur: a.erreur, contacts, coffre: c.liste });
  }, []);
  useEffect(() => { recharger(); }, [recharger]);

  const visibles = useMemo(() => filtrerInterventions(liste || [], filtres), [liste, filtres]);
  const aValider = useMemo(() => nombreAValider(liste || []), [liste]);
  const cumuls = useMemo(() => cumulsParFluide(liste || []), [liste]);
  const equipement = (id) => equipements.liste.find((x) => String(x.id) === String(id)) || null;
  const nomChantier = (id) => (chantiers || []).find((c) => String(c.id) === String(id))?.nom || id;

  return (
    <div style={{ flex: 1, overflow: "auto", padding: "20px 24px", color: T?.text }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
        <Icon as={Wrench} size={22} color={acc.accent} />
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0 }}>{TITRE_PAGE_INTERVENTIONS}</h1>
      </div>
      <p style={{ fontSize: FONT.sm.size, color: T?.textSub, margin: "0 0 16px" }}>
        Mises en service, entretiens, contrôles d'étanchéité, dépannages et récupérations de fluide, rattachés aux équipements du parc.
        Une intervention saisie est validée par le bureau ; validée, elle ne se modifie plus. La mise en service signée devient automatiquement la première intervention de chaque équipement.
        Pour saisir une intervention : page « Parc », bouton « Interventions » de l'équipement.
      </p>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end", marginBottom: 14 }}>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: FONT.sm.size, paddingBottom: 8 }}>
          <input data-filtre="a-valider" type="checkbox" checked={filtres.aValider} onChange={(e) => setFiltres({ ...filtres, aValider: e.target.checked })} />
          À valider{liste ? ` (${aValider})` : ""}
        </label>
        <label style={{ display: "block", minWidth: 200 }}>
          <span style={{ fontSize: FONT.xs.size, fontWeight: 700, color: T?.textSub, display: "block", marginBottom: 5 }}>Type</span>
          <select data-filtre="type" value={filtres.type} onChange={(e) => setFiltres({ ...filtres, type: e.target.value })}
            style={{ width: "100%", padding: "8px 10px", borderRadius: RADIUS.md, border: `1px solid ${T?.border}`, background: T?.inputBg || T?.card, color: T?.text, fontFamily: "inherit" }}>
            <option value="">Tous</option>
            {TYPES_INTERVENTION.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>
      </div>

      {liste === null && !erreur && <p style={{ color: T?.textMuted }}>Chargement des interventions…</p>}
      {erreur && (
        <p style={{ color: "#ef4444", display: "flex", gap: 6, alignItems: "center" }}>
          <Icon as={AlertTriangle} size={16} color="#ef4444" /> Interventions illisibles pour l'instant ({erreur}) : la liste n'est pas vide, elle n'a pas pu être lue.
        </p>
      )}
      {equipements.erreur && <p style={{ color: "#ef4444", fontSize: FONT.sm.size }}>Parc illisible ({equipements.erreur}) : les équipements ne peuvent pas être nommés.</p>}

      {liste && cumuls.fluides.length > 0 && (
        <div data-cumuls-fluides style={{ fontSize: FONT.sm.size, marginBottom: 14, padding: "8px 12px", borderRadius: RADIUS.md, border: `1px solid ${T?.border}` }}>
          <b>Fluides manipulés (interventions validées)</b>
          {cumuls.fluides.map((c) => (
            <div key={c.fluide}>{c.fluide} : {nombreFr(c.kgCharges)} kg chargés, {nombreFr(c.kgRecuperes)} kg récupérés ({c.nbInterventions} intervention{c.nbInterventions > 1 ? "s" : ""}){c.sansPoids ? ` — ${c.sansPoids} récupération(s) sans poids saisi` : ""}</div>
          ))}
          {cumuls.enAttente > 0 && <div style={{ color: "#b45309" }}>{cumuls.enAttente} intervention{cumuls.enAttente > 1 ? "s" : ""} en attente de validation, non comptée{cumuls.enAttente > 1 ? "s" : ""}.</div>}
        </div>
      )}

      {liste && liste.length === 0 && <p style={{ color: T?.textMuted }}>Aucune intervention enregistrée pour l'instant.</p>}
      {liste && liste.length > 0 && visibles.length === 0 && <p style={{ color: T?.textMuted }}>{filtres.aValider ? "Aucune intervention à valider." : "Aucune intervention ne correspond aux filtres."}</p>}

      {visibles.length > 0 && (
        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {visibles.map((i) => (
            <li key={i.id} data-intervention={i.id} style={{ padding: "10px 0", borderTop: `1px solid ${T?.border}` }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "baseline" }}>
                <b>{dateFr(String(i.date_intervention || "").slice(0, 10)) || "date non renseignée"}</b>
                <span>{libelleTypeIntervention(i.type)}</span>
                <span style={{ color: T?.textSub }}>{libelleEquipement(equipement(i.equipement_id))}</span>
                {i.chantier_id && <span style={{ fontSize: FONT.xs.size, color: T?.textMuted }}>Chantier : {nomChantier(i.chantier_id)}</span>}
                <StatutIntervention intervention={i} T={T} />
              </div>
              <DetailIntervention intervention={i} T={T} />
              <ActionsValidation intervention={i} T={T} auteur={auteur} peutValider={peutValider} onFait={() => recharger()} />
              <BlocAttestationEntretien T={T} intervention={i} equipement={equipement(i.equipement_id)} envois={attestations.envois} erreurEnvois={attestations.erreur}
                contacts={attestations.contacts} documentsCoffre={attestations.coffre} aujourdhui={aujourdhui} auteur={auteur} peutEnvoyer={peutValider} onEnvoye={rechargerEnvois} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
