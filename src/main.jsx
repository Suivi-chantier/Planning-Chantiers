import React from 'react'
import ReactDOM from 'react-dom/client'
import { initPWA } from './pwa.js'

// /espace-client = espace des clients Profero Invest (lecture seule, sa propre page).
// /espace-sous-traitant = espace des sous-traitants (projet « Chantiers sous-traités », tâche 12) :
// même principe, sa propre page, aucun écran collaborateur.
// Tout le reste = application collaborateurs, inchangée. Chaque espace est chargé à la
// demande : un client ou un sous-traitant ne télécharge pas le code du bureau, et inversement.
// Le service worker du bureau n'est pas enregistré depuis ces espaces (voir
// navigateFallbackDenylist dans vite.config.js).
const estPortailClient = /^\/espace-client(\/|$)/.test(window.location.pathname)
const estEspaceSousTraitant = /^\/espace-sous-traitant(\/|$)/.test(window.location.pathname)
// /o/:jeton = page publique d'une opportunité Invest (sans connexion, tâche 17). Même principe :
// code propre, aucun accès au bureau, pas de service worker.
const estPagePublique = /^\/o\/[^/]+\/?$/.test(window.location.pathname)

if (!estPortailClient && !estPagePublique && !estEspaceSousTraitant) initPWA()

const Racine = React.lazy(() =>
  estPortailClient ? import('./Portail/PortailClient.jsx')
    : estEspaceSousTraitant ? import('./SousTraitant/EspaceSousTraitant.jsx')
    : estPagePublique ? import('./PagePublique/PageOpportunitePublique.jsx')
    : import('./App.jsx')
)

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <React.Suspense fallback={null}><Racine /></React.Suspense>
  </React.StrictMode>
)
