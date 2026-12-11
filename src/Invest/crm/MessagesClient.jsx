// src/Invest/crm/MessagesClient.jsx — fiche client, bloc « Messages du client (espace client) » (tâche 12 du projet
// portail-client-invest) : chargement et appels ; l'affichage est dans MessagesClientEcran.jsx.
//   - lecture : la table invest_portail_messages (lecture réservée aux collaborateurs Invest ayant la page CRM ou
//     Structuration, refus côté base pour les autres), 200 derniers messages du client ;
//   - écriture : DEUX fonctions de la base, jamais la table en direct :
//       invest_envoyer_message_client (réponse ; la base contrôle les droits, le texte, l'accès portail du client,
//       et marque lus les messages du client antérieurs) ;
//       invest_marquer_messages_client_lus (lu sans répondre).
//     Un double clic n'envoie qu'une demande (unSeulEnvoi), bouton désactivé pendant l'envoi.
//   - bandeau « N message(s) non lu(s) du client » (tâche 13) : MÊME lecture que le fil, plus les colonnes de trace de
//     l'alerte (alerte_*, écrites par la base à l'arrivée du message). Si ces colonnes n'existent pas encore (migration
//     de la tâche 13 non appliquée), le fil est relu sans elles et le bandeau dit « base pas à jour ». Calcul dans
//     alerteMessages.mjs (module pur ; « maintenant » lui est passé ici).
import React, { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../supabase";
import MessagesClientEcran from "./MessagesClientEcran.jsx";
import AlerteMessagesEcran from "./AlerteMessagesEcran.jsx";
import { filBureau, controlerMessage, messageErreurEnvoi, unSeulEnvoi, baseNonAJour, TEXTES_MESSAGES_BUREAU as TX } from "../../Portail/messagesVue.js";
import { alerteMessages, colonnesAlerteAbsentes, COLONNES_ALERTE } from "./alerteMessages.js";

const COLONNES_FIL = "id,auteur,auteur_utilisateur_id,texte,envoye_le,lu_client_le,lu_bureau_le";

export default function MessagesClient({ T, clientId, utilisateurs = [], rev = 0 }) {
  const [lecture, setLecture] = useState(undefined);
  const [alerteIndisponible, setAlerteIndisponible] = useState(false);
  const [saisie, setSaisie] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [retour, setRetour] = useState(null);
  const garde = useRef(unSeulEnvoi());

  const charger = useCallback(() => {
    let actif = true;
    setLecture(undefined);
    const lire = (colonnes) => Promise.resolve(supabase.from("invest_portail_messages").select(colonnes)
      .eq("client_id", clientId).order("envoye_le", { ascending: false }).order("id", { ascending: false }).limit(200))
      .then((r) => r, (e) => ({ data: null, error: { message: e?.message || "lecture impossible" } }));
    lire(`${COLONNES_FIL},${COLONNES_ALERTE.join(",")}`)
      .then((r) => (colonnesAlerteAbsentes(r.error) ? lire(COLONNES_FIL).then((r2) => ({ ...r2, sansAlerte: true })) : r))
      .then((r) => { if (actif) { setAlerteIndisponible(!!r.sansAlerte); setLecture(r); } });
    return () => { actif = false; };
  }, [clientId]);
  useEffect(() => charger(), [charger, rev]);

  const appeler = async (fonction, args) => {
    try { return await supabase.rpc(fonction, args); } catch (e) { return { data: null, error: { message: e?.message || "erreur réseau" } }; }
  };

  const repondre = () => garde.current(async () => {
    const c = controlerMessage(saisie);
    if (!c.ok) { setRetour({ ok: false, texte: c.raison }); return; }
    setOccupe(true); setRetour(null);
    const r = await appeler("invest_envoyer_message_client", { p_client_id: clientId, p_texte: c.texte });
    setOccupe(false);
    if (r.error) { setRetour({ ok: false, texte: messageErreurEnvoi(r.error, { bureau: true }) }); return; }
    setSaisie(""); setRetour({ ok: true, texte: TX.envoye });
    charger();
  });

  const marquerLus = () => garde.current(async () => {
    setOccupe(true); setRetour(null);
    const r = await appeler("invest_marquer_messages_client_lus", { p_client_id: clientId });
    setOccupe(false);
    if (r.error) { setRetour({ ok: false, texte: messageErreurEnvoi(r.error, { bureau: true }) }); return; }
    charger();
  });

  const alerte = alerteMessages({ lecture, alerteIndisponible, maintenant: Date.now(), utilisateurs, baseNonAJour });
  return (
    <MessagesClientEcran T={T} fil={filBureau(lecture, utilisateurs)} bandeau={<AlerteMessagesEcran T={T} alerte={alerte} />} saisie={saisie} onSaisie={(v) => { setSaisie(v); setRetour(null); }}
      onRepondre={repondre} onMarquerLus={marquerLus} occupe={occupe} retour={retour} onReessayer={charger} />
  );
}
