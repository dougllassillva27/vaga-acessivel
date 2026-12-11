import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import Admin from './Admin.jsx'
import Indicar from './Indicar.jsx'
import './style.css'

const rota = window.location.pathname

let componente = <App />
if (rota.startsWith('/admin')) componente = <Admin />
else if (rota.startsWith('/indicar')) componente = <Indicar />

createRoot(document.getElementById('root')).render(componente)

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
