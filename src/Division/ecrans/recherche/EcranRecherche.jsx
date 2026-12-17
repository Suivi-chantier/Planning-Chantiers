// Profero Plan — écran de recherche « Bien ou opération » (projet
// plan-decoupe-premiers-retours, tâche 3, demande de François du 17/12/2026),
// à la place de la liste déroulante de 123 biens et 41 opérations.
//
// En tête : « Études récentes » (dernières études modifiées), pour y revenir en
// un geste. Puis la barre de recherche (filtre à chaque frappe, sans accents ni
// casse), les filtres combinables, le compteur « N résultats » et les cartes.
// Aucun résultat : « Aucun résultat pour « … » avec ces filtres » + « Effacer ».
// Calculs dans le module pur rechercheRattachement.mjs ; données reçues de la
// page (biens, opérations) et de useDonneesRecherche (études, liens).
import React, { useMemo } from "react";
import { Search, Clock, FolderOpen } from "lucide-react";
import { Icon } from "../../../ui";
import { useEcranEtroit } from "../useEcranEtroit.js";
import {
  elementsRecherche, filtrerElements, optionsFiltres, filtresActifs, compteurResultats, messageAucunResultat, etudesRecentes, FILTRES_VIDES,
} from "../rechercheRattachement.js";
import FiltresRecherche from "./FiltresRecherche.jsx";
import CarteResultat from "./CarteResultat.jsx";

const dateFr = (d) => (d ? new Date(d).toLocaleDateString("fr-FR") : "date inconnue");

export default function EcranRecherche({ T, s, listes, donnees, filtres, setFiltres, onChoisir, onOuvrirEtude, avertissements = null }) {
  const etroit = useEcranEtroit();
  const elements = useMemo(() => elementsRecherche({ ...listes, etudes: donnees.etudes, liens: donnees.liens }), [listes, donnees.etudes, donnees.liens]);
  const resultats = useMemo(() => filtrerElements(elements, filtres), [elements, filtres]);
  const options = useMemo(() => optionsFiltres(elements, filtres), [elements, filtres]);
  const recentes = useMemo(() => etudesRecentes(donnees.etudes, listes, etroit ? 3 : 5), [donnees.etudes, listes, etroit]);
  const changer = (m) => setFiltres((f) => ({ ...f, ...m }));
  const actifs = filtresActifs(filtres);
  const effacer = () => setFiltres(FILTRES_VIDES);

  return (
    <div data-plan-recherche="">
      {recentes.length > 0 && (
        <div style={s.card} data-plan-recherche-recentes={recentes.length}>
          <div style={{ ...s.titre, display: "flex", alignItems: "center", gap: 8 }}><Icon as={Clock} size={15}/> Études récentes</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {recentes.map((r) => (
              <button key={r.etude.id} type="button" onClick={() => onOuvrirEtude(r.etude)} data-plan-recherche-recente={r.etude.id}
                style={{ ...s.bouton(), justifyContent: "space-between", textAlign: "left", width: "100%", border: `1px solid ${T.border}` }}>
                <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{r.etude.nom}
                  <span style={{ fontWeight: 500, color: T.textSub }}> · {r.libelle} · modifiée le {dateFr(r.date)}</span></span>
                <Icon as={FolderOpen} size={14}/>
              </button>
            ))}
          </div>
        </div>
      )}

      <div style={s.card} data-plan-v2-rattachement="">
        <label style={s.label} htmlFor="plan-recherche-saisie">Bien ou opération</label>
        <div style={{ position: "relative" }}>
          <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: T.textSub, display: "inline-flex" }}><Icon as={Search} size={15}/></span>
          <input id="plan-recherche-saisie" type="search" value={filtres.recherche} autoComplete="off" data-plan-recherche-saisie=""
            placeholder="Référence, adresse, ville, nom de l'opération…" onChange={(e) => changer({ recherche: e.target.value })}
            style={{ ...s.input, paddingLeft: 36, fontSize: 15 }}/>
        </div>
        <FiltresRecherche T={T} s={s} etroit={etroit} options={options} filtres={filtres} changer={changer}/>
        {avertissements}
        {donnees.charge && donnees.erreurEtudes && (
          <div style={{ ...s.erreur, marginTop: 8 }}>Études illisibles ({donnees.erreurEtudes}) : leur nombre n'est pas affiché sur les cartes.</div>
        )}
        {donnees.charge && donnees.erreurLiens && (
          <div style={{ ...s.erreur, marginTop: 8 }}>Lien bien ↔ opération illisible ({donnees.erreurLiens}) : les études d'un bien ne sont pas comptées sur l'opération qui en est issue.</div>
        )}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
          <span style={{ fontWeight: 800, fontSize: 14 }} data-plan-recherche-compteur={resultats.length}>{compteurResultats(resultats.length)}</span>
          {actifs && <button type="button" onClick={effacer} style={s.bouton()} data-plan-recherche-effacer="">Effacer les filtres</button>}
        </div>
      </div>

      {resultats.length === 0 ? (
        <div style={{ ...s.card, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }} data-plan-recherche-aucun="">
          <span style={s.vide}>{messageAucunResultat(filtres)}</span>
          {actifs && <button type="button" onClick={effacer} style={s.boutonPrincipal()}>Effacer</button>}
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: etroit ? "minmax(0, 1fr)" : "repeat(auto-fill, minmax(280px, 1fr))", gap: 8 }}>
          {resultats.map((e) => <CarteResultat key={e.valeur} T={T} s={s} element={e} onChoisir={onChoisir}/>)}
        </div>
      )}
    </div>
  );
}
