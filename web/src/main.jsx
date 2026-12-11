import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import Admin from './Admin.jsx'
import './style.css'

const naRotaAdmin = window.location.pathname.startsWith('/admin')

createRoot(document.getElementById('root')).render(naRotaAdmin ? <Admin /> : <App />)
