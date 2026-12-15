// src/Invest/crm/ApercuClient.jsx — « Voir comme le client » (fiche Client V2, administrateurs).
//
// Montre, en LECTURE SEULE, l'écran exact du client dans son espace /espace-client, sans se
// connecter à son compte. Les données viennent de la fonction de base portail_apercu_client
// (réservée aux administrateurs, refus côté base pour tout autre rôle), qui lit les mêmes vues
// portail_* que le client. L'affichage est le composant du client lui-même (EspaceClientEcran),
// avec lectureSeule : aucun bouton d'écriture, aucune saisie, aucun dépôt, aucune action passée.
// Une erreur de lecture s'affiche comme une erreur, jamais comme un écran vide.
// Rubrique « Actualités immobilières » (tâche 17) : lue à part (fonction portail_actualites, mode aperçu réservé
// aux administrateurs), montrée même quand l'interrupteur « portail_actualites_clients » est fermé, avec un bandeau
// « pas encore visible des clients » : c'est ainsi qu'on l'essaie sans l'ouvrir aux clients.
import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "../../supabase";
import { EspaceClientEcran, CSS_ESPACE } from "../../Portail/PortailEcran";
import { propsApercu, bandeauApercu } from "../../Portail/apercuVue";
import { LECTURE_PORTAIL } from "../../Portail/lecturePortail";
import { lireActualites } from "../../Portail/lectureActualites";
import { sectionActualites } from "../../Portail/actualitesVue";
import { Discret, ROUGE } from "./ui";
// Lancement 4f : l'accueil de la première connexion, montré à la demande seulement (jamais tout seul),
// sans rien écrire sur l'appareil du collaborateur.
import AccueilEcran from "../../Portail/AccueilEcran";
import { appareilDuNavigateur, TEXTES_ACCUEIL } from "../../Portail/accueilVue";

const aujourdhui = () => new Date().toISOString().slice(0, 10);

/** Affichage de l'aperçu (aucun appel à la base) : bandeau + écran du client en lecture seule. */
export function ApercuClientEcran({ T, client, vue, aujourdhui: jour, onFermer }) {
  const qui = vue.etat === "pret" ? vue.espace.client : client;
  // Accueil de la première connexion : fermé par défaut ; l'appareil est lu au clic (celui du collaborateur).
  const [accueil, setAccueil] = useState(null);
  const voirAccueil = () => setAccueil(appareilDuNavigateur({ agent: navigator.userAgent, pointsTactiles: navigator.maxTouchPoints }));
  return (
    <div style={{ marginBottom: 14 }}>
      <div role="status" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap",
        background: "#071426", color: "#fff", border: "2px solid #d6a84c", borderRadius: 12, padding: "10px 14px", marginBottom: 10 }}>
        <strong style={{ fontSize: 14 }}>{bandeauApercu(qui)}</strong>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {vue.etat === "pret" && <button className="inv-btn inv-btn-sm" onClick={voirAccueil}>{TEXTES_ACCUEIL.apercu}</button>}
          <button className="inv-btn inv-btn-sm" onClick={onFermer}>Fermer l'aperçu</button>
        </div>
      </div>
      {vue.etat === "chargement" && <Discret T={T}>Chargement de l'aperçu…</Discret>}
      {vue.etat === "erreur" && (
        <Discret T={T} style={{ color: ROUGE }}>
          {vue.refuse ? "Aperçu refusé : réservé aux administrateurs." : `Aperçu impossible pour le moment (${vue.message}).`}
        </Discret>
      )}
      {vue.etat === "sans_compte" && (
        <Discret T={T}>Ce client n'a pas d'accès actif au portail : il ne voit rien pour le moment. Invitez-le depuis « Gérer l'accès au portail ».</Discret>
      )}
      {vue.etat === "pret" && (
        <div className="pc-racine" style={{ minHeight: 0, borderRadius: 16, overflow: "hidden", border: "1px solid rgba(15,23,42,.12)" }}>
          <style>{CSS_ESPACE}</style>
          <EspaceClientEcran espace={vue.espace} infos={vue.infos} pieces={vue.pieces} aujourdhui={jour} lecture={LECTURE_PORTAIL} lectureSeule={true} actions={{}} />
          {accueil && <AccueilEcran espace={vue.espace} appareil={accueil} onFermer={() => setAccueil(null)} />}
        </div>
      )}
    </div>
  );
}

/** Chargement : une seule lecture, par la fonction de base réservée aux administrateurs. */
export default function ApercuClient({ T, client, onFermer }) {
  const [vue, setVue] = useState({ etat: "chargement" });
  const charger = useCallback(async () => {
    setVue({ etat: "chargement" });
    setVue(propsApercu(await supabase.rpc("portail_apercu_client", { p_client_id: client.id })));
  }, [client.id]);
  useEffect(() => { charger(); }, [charger]);
  const [actualites, setActualites] = useState(undefined);
  useEffect(() => {
    let actif = true;
    lireActualites({ apercu: true }).then((r) => { if (actif) setActualites(sectionActualites(r, { apercu: true })); },
      () => { if (actif) setActualites(sectionActualites({ error: { message: "lecture impossible" } }, { apercu: true })); });
    return () => { actif = false; };
  }, []);
  // La rubrique rejoint l'espace du client (même écran) ; tant qu'elle n'est pas lue : « Chargement des actualités… ».
  const vueAffichee = vue.etat === "pret"
    ? { ...vue, espace: { ...vue.espace, actualites: actualites ?? sectionActualites(undefined, { apercu: true }) } } : vue;
  return <ApercuClientEcran T={T} client={client} vue={vueAffichee} aujourdhui={aujourdhui()} onFermer={onFermer} />;
}
