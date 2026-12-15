// src/Invest/crm/MissionPleinePage.jsx — Mission (ou étude patrimoniale) en pleine page, ouverte directement
// depuis le tableau CRM ou la fiche client (projet simplification-crm, tâche 1).
//
// Fil d'Ariane à trois niveaux : CRM › NOM Prénom › Mission (référence — libellé) ou Étude patrimoniale.
// « CRM » ramène au tableau (rechargé), le nom du client ramène à sa fiche. Les onglets de la mission
// (FicheDossier) et l'étude (StructurationPatrimoniale) sont affichés tels quels : rien ne change dans leur contenu.
// Lecture seule ici : la fiche client (invest_clients) et les références des missions, pour le fil d'Ariane.
import React, { useEffect, useState } from "react";
import { supabase } from "../../supabase";
import FicheDossier from "../dossiers/FicheDossier";
import StructurationPatrimoniale from "../Structuration";
import { FilAriane, Vide, Discret } from "./ui";

export const ETUDE = "etude";

const nomAffiche = (c) => [String(c?.nom || "").toUpperCase(), c?.prenom].filter(Boolean).join(" ") || "Client";
const libelleMission = (d) => (d ? `Mission ${[d.reference, d.libelle].filter(Boolean).join(" — ")}`.trim() : "Mission");

export default function MissionPleinePage({ clientId, dossierId, profil, T, onRetourCrm, onClient, onOpenBien = null }) {
  const [client, setClient] = useState(null);
  const [erreur, setErreur] = useState("");
  const [dossiers, setDossiers] = useState(null);   // null = pas encore lu ou illisible (le fil affiche alors « Mission »)
  const [courant, setCourant] = useState(dossierId); // la fiche mission permet de changer de dossier : le fil suit

  useEffect(() => {
    let actif = true;
    setClient(null); setErreur(""); setCourant(dossierId);
    Promise.all([
      supabase.from("invest_clients").select("*").eq("id", clientId).single(),
      supabase.from("invest_dossiers").select("id,reference,libelle").eq("client_id", clientId),
    ]).then(([rc, rd]) => {
      if (!actif) return;
      if (rc.error) { setErreur(rc.error.message); return; }
      setClient(rc.data);
      setDossiers(rd.error ? null : (rd.data || []));
    });
    return () => { actif = false; };
  }, [clientId, dossierId]);

  const etude = dossierId === ETUDE;
  const dossier = dossiers?.find((d) => d.id === courant) || null;
  const fil = [
    { libelle: "CRM", onClick: onRetourCrm },
    { libelle: client ? nomAffiche(client) : "Client", onClick: () => onClient("ensemble") },
    { libelle: etude ? "Étude patrimoniale" : libelleMission(dossier) },
  ];

  if (erreur) return (<><FilAriane T={T} elements={fil} /><Vide T={T} titre="Client illisible" texte={erreur} /></>);
  if (!client) return (<><FilAriane T={T} elements={fil} /><Discret T={T}>Chargement de la mission…</Discret></>);

  return (
    <div data-mission-pleine-page="oui">
      <FilAriane T={T} elements={fil} />
      {etude
        ? <StructurationPatrimoniale key={client.id} profil={profil} T={T} clientIdFixe={client.id} />
        : <FicheDossier client={client} T={T} profil={profil} dossierIdInitial={dossierId} onOpenBien={onOpenBien}
            onDossierChange={(d) => { if (d?.dossierId) setCourant(d.dossierId); }}
            onClientOnglet={(o) => onClient(o)} />}
    </div>
  );
}
