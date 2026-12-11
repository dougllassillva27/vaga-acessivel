import { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'

const ESTILO = 'https://tiles.openfreemap.org/styles/liberty'
const CENTRO = [-51.006475, -29.638144]
const FILTROS = [
  { id: 'todos', rotulo: 'Todas as vagas' },
  { id: 'pcd', rotulo: 'Pessoa com deficiência' },
  { id: 'idoso', rotulo: 'Idoso' }
]

function filtroDaUrl() {
  const tipo = new URLSearchParams(window.location.search).get('tipo')
  return FILTROS.some((f) => f.id === tipo) ? tipo : 'todos'
}

function formatarData(iso) {
  if (!iso) return 'sem data'
  const [ano, mes, dia] = iso.slice(0, 10).split('-')
  return `${dia}/${mes}/${ano}`
}

export default function App() {
  const mapaRef = useRef(null)
  const mapa = useRef(null)
  const [filtro, setFiltro] = useState(filtroDaUrl)
  const [vagas, setVagas] = useState([])
  const [estado, setEstado] = useState('carregando')

  useEffect(() => {
    const url = new URL(window.location.href)
    if (filtro === 'todos') url.searchParams.delete('tipo')
    else url.searchParams.set('tipo', filtro)
    window.history.replaceState({}, '', url)
  }, [filtro])

  useEffect(() => {
    const m = new maplibregl.Map({
      container: mapaRef.current,
      style: ESTILO,
      center: CENTRO,
      zoom: 14,
      attributionControl: { compact: true }
    })
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    m.addControl(new maplibregl.GeolocateControl({ trackUserLocation: false, showAccuracyCircle: false }), 'top-right')
    mapa.current = m
    return () => m.remove()
  }, [])

  useEffect(() => {
    let cancelado = false
    setEstado('carregando')
    fetch(`/api/vagas?tipo=${filtro}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((dados) => {
        if (cancelado) return
        setVagas(dados.features || [])
        setEstado('pronto')
      })
      .catch(() => !cancelado && setEstado('erro'))
    return () => {
      cancelado = true
    }
  }, [filtro])

  useEffect(() => {
    const m = mapa.current
    if (!m || estado !== 'pronto') return

    const fonte = 'vagas'
    const dados = { type: 'FeatureCollection', features: vagas }

    if (m.getSource(fonte)) {
      m.getSource(fonte).setData(dados)
    } else {
      m.addSource(fonte, { type: 'geojson', data: dados })
      m.addLayer({
        id: 'vagas-ponto',
        type: 'circle',
        source: fonte,
        paint: {
          'circle-color': ['match', ['get', 'tipo'], 'pcd', '#1a73e8', '#b26a00'],
          'circle-radius': 11,
          'circle-stroke-width': 3,
          'circle-stroke-color': '#ffffff'
        }
      })
      m.on('click', 'vagas-ponto', (evento) => {
        const p = evento.features[0].properties
        new maplibregl.Popup({ offset: 14 })
          .setLngLat(evento.features[0].geometry.coordinates)
          .setHTML(
            `<strong>${p.tipo === 'pcd' ? 'Vaga PCD' : 'Vaga para idoso'}</strong><br>` +
              `${p.quantidade} vaga(s)<br>${p.endereco || 'sem endereço'}<br>` +
              `<small>verificada em ${formatarData(p.verificado_em)}</small>`
          )
          .addTo(m)
      })
      m.on('mouseenter', 'vagas-ponto', () => {
        m.getCanvas().style.cursor = 'pointer'
      })
      m.on('mouseleave', 'vagas-ponto', () => {
        m.getCanvas().style.cursor = ''
      })
    }

    if (vagas.length > 0) {
      const limites = new maplibregl.LngLatBounds()
      for (const f of vagas) limites.extend(f.geometry.coordinates)
      m.fitBounds(limites, { padding: 60, maxZoom: 15, duration: 0 })
    }
  }, [vagas, estado])

  return (
    <div className="app">
      <header className="topo">
        <h1>Vaga Acessível</h1>
        <p>Vagas reservadas para PCD e idoso em Sapiranga e Campo Bom</p>
      </header>

      <div className="filtros" role="group" aria-label="Filtrar por tipo de vaga">
        {FILTROS.map((f) => (
          <button
            key={f.id}
            type="button"
            className={filtro === f.id ? 'filtro ativo' : 'filtro'}
            aria-pressed={filtro === f.id}
            onClick={() => setFiltro(f.id)}
          >
            {f.rotulo}
          </button>
        ))}
      </div>

      <main className="mapa" ref={mapaRef} aria-label="Mapa de vagas preferenciais" />

      <footer className="rodape">
        {estado === 'carregando' && <span>Carregando vagas…</span>}
        {estado === 'erro' && <span role="alert">Não foi possível carregar as vagas. Tente novamente.</span>}
        {estado === 'pronto' && (
          <span>
            {vagas.length} vaga(s) encontrada(s). Dado do projeto, sujeito a conferência no local.
          </span>
        )}
        <a className="link-indicar" href="/indicar">Viu uma vaga que falta? Indique aqui</a>
      </footer>
    </div>
  )
}
