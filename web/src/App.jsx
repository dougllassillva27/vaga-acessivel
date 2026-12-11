import { useEffect, useMemo, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { escaparHtml } from './escape.js'
import { separarSobrepostas } from './sobrepostas.js'
import { CIDADES, filtrarPorCidade } from './cidades.js'
import { ESTILO_VETORIAL, SATELITE, semCorteDeZoom } from './estilos.js'

const ESTILO = ESTILO_VETORIAL
const CENTRO = [-51.006475, -29.638144]
const FILTROS = [
  { id: 'todos', rotulo: 'Todas', nome: 'Todas as vagas' },
  { id: 'pcd', rotulo: 'PCD', nome: 'Vagas para pessoa com deficiência' },
  { id: 'idoso', rotulo: 'Idoso', nome: 'Vagas para idoso' }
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
  const listaRef = useRef(null)
  const [filtro, setFiltro] = useState(filtroDaUrl)
  const [vagas, setVagas] = useState([])
  const [estado, setEstado] = useState('carregando')
  const [listaAberta, setListaAberta] = useState(false)
  const [vista, setVista] = useState('mapa')
  const [mapaPronto, setMapaPronto] = useState(false)
  const [cidade, setCidade] = useState('todas')
  const estiloVetorial = useRef(null)
  const aguardandoEstilo = useRef(false)
  const acoesRef = useRef({})

  // A lista mostrada no mapa, no contador e na lista textual.
  const vagasVisiveis = useMemo(() => filtrarPorCidade(vagas, cidade), [vagas, cidade])

  const htmlPopup = (p, mensagem) => {
    const titulo = p.tipo === 'pcd' ? 'Vaga PCD' : 'Vaga para idoso'
    const endereco = escaparHtml(p.endereco) || 'sem endereço'
    const referencia = p.referencia ? escaparHtml(p.referencia) : ''
    const quantidade = escaparHtml(p.quantidade)
    const linhas = [
      `<strong>${titulo}</strong>`,
      `<span class="popup-linha">${quantidade} vaga(s) · ${endereco}</span>`,
      referencia ? `<span class="popup-linha">${referencia}</span>` : '',
      `<span class="popup-meta">verificada em ${escaparHtml(formatarData(p.verificado_em))}</span>`,
      p.status === 'em_verificacao'
        ? '<span class="popup-alerta">Em verificação pela comunidade</span>'
        : '',
      p.ocupada_30d > 0
        ? `<span class="popup-meta">${escaparHtml(p.ocupada_30d)} relato(s) de ocupação em 30 dias</span>`
        : '',
      p.desatualizada
        ? '<span class="popup-alerta">Não verificada há mais de 12 meses</span>'
        : '',
      '<div class="popup-acoes">' +
        '<button type="button" class="popup-rota" data-acao="rota">Ir até o local</button>' +
        '<button type="button" data-acao="sumiu">Não existe mais</button>' +
        '<button type="button" data-acao="ocupada">Ocupada indevidamente</button>' +
        '</div>',
      mensagem ? `<span class="popup-msg">${escaparHtml(mensagem)}</span>` : ''
    ]
    return `<div class="popup-vaga">${linhas.filter(Boolean).join('')}</div>`
  }

  const ligarBotoes = (popup, props) => {
    const elemento = popup.getElement()
    if (!elemento) return
    elemento.querySelectorAll('[data-acao]').forEach((botao) => {
      botao.addEventListener('click', (evento) => {
        evento.stopPropagation()
        const acao = botao.getAttribute('data-acao')
        if (acao === 'rota') {
          abrirRota(props)
          return
        }
        acoesRef.current.sinalizarVaga(props.id, acao, popup, props)
      })
    })
  }

  const abrirRota = (p) => {
    const lat = Number(p.lat)
    const lon = Number(p.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return

    const rotulo = encodeURIComponent(`Vaga ${p.tipo === 'pcd' ? 'PCD' : 'idoso'}${p.endereco ? ' - ' + p.endereco : ''}`)
    const android = /Android/i.test(navigator.userAgent)

    if (android) {
      window.location.href = `geo:${lat},${lon}?q=${lat},${lon}(${rotulo})`
      return
    }
    window.open(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`, '_blank', 'noopener')
  }

  const sinalizarVaga = async (vagaId, tipo, popup, props) => {
    try {
      const r = await fetch(`/api/vagas/${vagaId}/sinalizar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo })
      })
      const dados = await r.json()
      const mensagem = r.ok ? dados.mensagem : dados.erro || 'Não foi possível registrar agora.'
      const atualizadas = await fetch(`/api/vagas?tipo=${filtro}`).then((x) => x.json())
      setVagas(atualizadas.features || [])
      const nova = (atualizadas.features || []).find((f) => f.properties.id === vagaId)
      const propsAtuais = nova ? nova.properties : props
      popup.setHTML(htmlPopup(propsAtuais, mensagem))
      ligarBotoes(popup, propsAtuais)
    } catch {
      popup.setHTML(htmlPopup(props, 'Falha de conexão. Tente novamente.'))
      ligarBotoes(popup, props)
    }
  }

  acoesRef.current = { htmlPopup, ligarBotoes, sinalizarVaga }

  // Fecha pelo botao e devolve o foco ao titulo, para quem usa teclado ou
  // leitor de tela nao ficar perdido no fim de uma lista que sumiu.
  const fecharLista = () => {
    const elemento = listaRef.current
    if (!elemento) return
    elemento.open = false
    const sumario = elemento.querySelector('summary')
    if (sumario) sumario.focus()
  }

  const alternarVista = (qual) => {
    const m = mapa.current
    if (!m || qual === vista) return
    aguardandoEstilo.current = true
    setVista(qual)
    if (qual === 'satelite') {
      // Satelite da Esri tem detalhe real ate z18.
      m.setMaxZoom(18)
      m.setStyle(SATELITE)
    } else {
      m.setMaxZoom(16)
      m.setStyle(estiloVetorial.current || ESTILO)
    }
  }

  useEffect(() => {
    const url = new URL(window.location.href)
    if (filtro === 'todos') url.searchParams.delete('tipo')
    else url.searchParams.set('tipo', filtro)
    window.history.replaceState({}, '', url)
  }, [filtro])

  useEffect(() => {
    let cancelado = false

    const criar = (estilo) => {
      if (cancelado || !mapaRef.current) return
      const m = new maplibregl.Map({
        container: mapaRef.current,
        style: estilo,
        center: CENTRO,
        zoom: 14,
        // Acima de z16 o provedor de tiles nao entrega mais feicao util: em z17
        // sobram 4 ruas na tela e em z18 apenas 2. Travar em 16 evita a faixa
        // em que o mapa esvazia e mostra "dado indisponivel".
        maxZoom: 16,
        attributionControl: { compact: true }
      })
      m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
      m.addControl(
        new maplibregl.GeolocateControl({ trackUserLocation: false, showAccuracyCircle: false }),
        'top-right'
      )
      mapa.current = m

      // Handlers uma unica vez por mapa. Filtrar pela layer dentro do handler
      // evita acumular um listener novo a cada troca de estilo (o que abriria
      // varios baloes no mesmo clique).
      m.on('click', (evento) => {
        if (!m.getLayer('vagas-ponto')) return
        const achadas = m.queryRenderedFeatures(evento.point, { layers: ['vagas-ponto'] })
        if (!achadas.length) return

        const alvo = achadas[0]
        const p = alvo.properties
        if (m.getLayer('vagas-selecionada')) {
          m.setFilter('vagas-selecionada', ['==', ['get', 'id'], p.id])
        }

        const popup = new maplibregl.Popup({
          offset: 16,
          closeButton: true,
          maxWidth: '300px',
          focusAfterOpen: false,
          className: 'popup-vaga-container'
        })
          .setLngLat(alvo.geometry.coordinates)
          .setHTML(acoesRef.current.htmlPopup(p, ''))
          .addTo(m)

        popup.on('close', () => {
          if (m.getLayer('vagas-selecionada')) {
            m.setFilter('vagas-selecionada', ['==', ['get', 'id'], -1])
          }
        })

        acoesRef.current.ligarBotoes(popup, p)
      })

      m.on('mousemove', (evento) => {
        if (!m.getLayer('vagas-ponto')) return
        const achadas = m.queryRenderedFeatures(evento.point, { layers: ['vagas-ponto'] })
        m.getCanvas().style.cursor = achadas.length ? 'pointer' : ''
      })
      // O mapa nasce depois do fetch do estilo. Sem este sinal, o efeito que
      // monta as camadas roda antes do mapa existir, sai cedo e nunca volta:
      // era o bug de carregar a pagina e nao ver nenhuma vaga ate trocar de vista.
      m.on('load', () => setMapaPronto(true))
      // Diagnostico opt-in: so expoe o mapa quando a URL pede ?debug.
      if (new URLSearchParams(window.location.search).has('debug')) {
        window.__mapa = m
      }
    }

    // O estilo do OpenFreeMap corta todas as camadas em zoom 14. Acima disso o
    // mapa nao "perde o dado": ele para de desenhar qualquer camada e mostra a
    // mensagem de dado indisponivel. Removendo esse corte a camada continua
    // sendo desenhada com o tile 14 esticado (overzoom), que e o que permite
    // conferir a calcada em zoom de rua.
    fetch(ESTILO)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('estilo'))))
      .then((estilo) => {
        const limpo = semCorteDeZoom(estilo)
        estiloVetorial.current = limpo
        criar(limpo)
      })
      .catch(() => criar(ESTILO))

    return () => {
      cancelado = true
      if (mapa.current) {
        mapa.current.remove()
        mapa.current = null
      }
    }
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

  const montarCamadas = (m, lista) => {
    const fonte = 'vagas'
    const dados = { type: 'FeatureCollection', features: separarSobrepostas(lista) }

    if (m.getSource(fonte)) {
      m.getSource(fonte).setData(dados)
      return
    }

    m.addSource(fonte, { type: 'geojson', data: dados })
    m.addLayer({
      id: 'vagas-ponto',
      type: 'circle',
      source: fonte,
      paint: {
        'circle-color': [
          'case',
          ['==', ['get', 'status'], 'em_verificacao'],
          '#7a7a7a',
          ['match', ['get', 'tipo'], 'pcd', '#1a73e8', '#b26a00']
        ],
        'circle-radius': 11,
        'circle-stroke-width': 3,
        'circle-stroke-color': '#ffffff'
      }
    })
    m.addLayer({
      id: 'vagas-selecionada',
      type: 'circle',
      source: fonte,
      filter: ['==', ['get', 'id'], -1],
      paint: {
        'circle-radius': 19,
        'circle-color': 'rgba(111, 179, 255, 0.16)',
        'circle-stroke-width': 3,
        'circle-stroke-color': '#6fb3ff'
      }
    })
  }

  useEffect(() => {
    const m = mapa.current
    if (!m || estado !== 'pronto' || !mapaPronto) return

    const montar = () => {
      aguardandoEstilo.current = false
      montarCamadas(m, vagasVisiveis)
    }

    // setStyle e assincrono. Se montar enquanto o estilo antigo ainda esta no ar,
    // a camada e criada nele e apagada quando o novo termina de carregar: era o
    // "mudo para satelite e somem todos os pontos".
    m.on('style.load', montar)
    if (!aguardandoEstilo.current && m.isStyleLoaded()) montar()

    return () => m.off('style.load', montar)
  }, [vagasVisiveis, estado, mapaPronto, vista])

  // Enquadrar so quando as vagas mudam: trocar de camada nao pode resetar o zoom.
  useEffect(() => {
    const m = mapa.current
    if (!m || estado !== 'pronto' || !mapaPronto) return

    if (vagasVisiveis.length === 0) {
      const alvo = CIDADES.find((c) => c.id === cidade)
      if (alvo?.centro) m.flyTo({ center: alvo.centro, zoom: 13, duration: 800 })
      return
    }

    const limites = new maplibregl.LngLatBounds()
    for (const f of vagasVisiveis) limites.extend(f.geometry.coordinates)
    m.fitBounds(limites, { padding: 60, maxZoom: 15, duration: 600 })
  }, [vagasVisiveis, estado, mapaPronto, cidade])

  return (
    <div className="app">
      <header className="topo">
        <h1>Vaga Acessível</h1>
        <p>Vagas reservadas para PCD e idoso em Sapiranga e Campo Bom</p>
      </header>

      <div className="filtros">
        <div className="barra-grupo barra-tipo" role="group" aria-label="Filtrar por tipo de vaga">
          {FILTROS.map((f) => (
            <button
              key={f.id}
              type="button"
              className={filtro === f.id ? 'filtro ativo' : 'filtro'}
              aria-pressed={filtro === f.id}
              aria-label={f.nome}
              onClick={() => setFiltro(f.id)}
            >
              {f.rotulo}
            </button>
          ))}
        </div>

        <div className="barra-grupo barra-cidade" role="group" aria-label="Filtrar por cidade">
          <select
            className="select-cidade"
            aria-label="Cidade"
            value={cidade}
            onChange={(evento) => setCidade(evento.target.value)}
          >
            {CIDADES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id === 'todas' ? 'Cidades' : c.rotulo}
              </option>
            ))}
          </select>

          <div className="chips-cidade">
            {CIDADES.map((c) => (
              <button
                key={c.id}
                type="button"
                className={cidade === c.id ? 'filtro ativo' : 'filtro'}
                aria-pressed={cidade === c.id}
                onClick={() => setCidade(c.id)}
              >
                {c.rotulo}
              </button>
            ))}
          </div>
        </div>

        <div className="barra-grupo barra-vista" role="group" aria-label="Camada do mapa">
          <button
            type="button"
            className={vista === 'mapa' ? 'filtro ativo' : 'filtro'}
            aria-pressed={vista === 'mapa'}
            onClick={() => alternarVista('mapa')}
          >
            Mapa
          </button>
          <button
            type="button"
            className={vista === 'satelite' ? 'filtro ativo' : 'filtro'}
            aria-pressed={vista === 'satelite'}
            onClick={() => alternarVista('satelite')}
          >
            Satélite
          </button>
        </div>
      </div>

      <main className="area-mapa">
        <div className="mapa" ref={mapaRef} aria-label="Mapa de vagas preferenciais" />
        <div className="legenda" role="group" aria-label="Legenda das cores do mapa">
          <span className="legenda-item">
            <span className="legenda-cor pcd" aria-hidden="true" />
            Vaga PCD
          </span>
          <span className="legenda-item">
            <span className="legenda-cor idoso" aria-hidden="true" />
            Vaga idoso
          </span>
        </div>
      </main>

      <details
        className="lista-vagas"
        ref={listaRef}
        onToggle={(evento) => setListaAberta(evento.currentTarget.open)}
      >
        <summary>
          <span>{listaAberta ? 'Fechar a lista de vagas' : `Ver a lista de vagas (${vagasVisiveis.length})`}</span>
          <span className="seta" aria-hidden="true" />
        </summary>
        <p className="dica">
          Esta lista tem as mesmas informações do mapa e serve para quem navega por leitor de tela ou prefere
          texto.
        </p>
        <ul>
          {vagasVisiveis.map((f) => {
            const p = f.properties
            return (
              <li key={`lista-${p.id}`}>
                <span className={p.tipo === 'pcd' ? 'etiqueta pcd' : 'etiqueta idoso'}>
                  {p.tipo === 'pcd' ? 'PCD' : 'Idoso'}
                </span>
                <span className="lista-endereco">
                  {p.quantidade} vaga(s) · {p.endereco || 'sem endereço'}
                  {p.referencia ? ` · ${p.referencia}` : ''}
                </span>
                <span className="lista-meta">
                  verificada em {formatarData(p.verificado_em)}
                  {p.desatualizada ? ' · desatualizada' : ''}
                </span>
                <button type="button" className="botao-secundario" onClick={() => abrirRota(p)}>
                  Ir até o local
                </button>
              </li>
            )
          })}
        </ul>
        <button type="button" className="botao-fechar-lista" onClick={fecharLista}>
          <span aria-hidden="true">✕</span> Fechar a lista
        </button>
      </details>

      <footer className="rodape">
        {estado === 'carregando' && <span>Carregando vagas…</span>}
        {estado === 'erro' && <span role="alert">Não foi possível carregar as vagas. Tente novamente.</span>}
        {estado === 'pronto' && (
          <span>
            {vagasVisiveis.length} vaga(s) encontrada(s). Dado do projeto, sujeito a conferência no local.
          </span>
        )}
        <a className="link-indicar" href="/indicar">Viu uma vaga que falta? Indique aqui</a>
      </footer>
    </div>
  )
}
