import { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import { SATELITE } from './estilos.js'

const ITENS_VAZIOS = { tipo: 'pcd', quantidade: 1, endereco: '', referencia: '' }

export default function Admin() {
  const mapaRef = useRef(null)
  const mapa = useRef(null)
  const marcador = useRef(null)
  const vagasRef = useRef([])
  const jaEnquadrou = useRef(false)
  const [logado, setLogado] = useState(null)
  const [senha, setSenha] = useState('')
  const [aviso, setAviso] = useState('')
  const [vagas, setVagas] = useState([])
  const [reportes, setReportes] = useState([])
  const [ponto, setPonto] = useState(null)
  const [form, setForm] = useState(ITENS_VAZIOS)
  const [coletando, setColetando] = useState(false)
  const [termo, setTermo] = useState('')
  const [resultados, setResultados] = useState([])
  const [buscando, setBuscando] = useState(false)
  const [editando, setEditando] = useState(null)
  const [buscandoEndereco, setBuscandoEndereco] = useState(false)

  const pedir = async (url, opcoes = {}) => {
    const resposta = await fetch(url, { credentials: 'same-origin', ...opcoes })
    if (resposta.status === 401) {
      setLogado(false)
      throw new Error('Sessão expirada')
    }
    return resposta
  }

  const carregarVagas = async () => {
    try {
      const r = await pedir('/api/admin/vagas')
      const dados = await r.json()
      setVagas(dados.vagas || [])
      vagasRef.current = dados.vagas || []
      desenharVagas(mapa.current, vagasRef.current)

      const m = mapa.current
      if (m && vagasRef.current.length && !jaEnquadrou.current) {
        jaEnquadrou.current = true
        const limites = new maplibregl.LngLatBounds()
        for (const v of vagasRef.current) limites.extend([Number(v.lon), Number(v.lat)])
        m.fitBounds(limites, { padding: 60, maxZoom: 16, duration: 0 })
      }
    } catch (e) {
      setAviso(e.message)
    }
  }

  const carregarReportes = async () => {
    try {
      const r = await pedir('/api/admin/reportes?status=pendente')
      const dados = await r.json()
      setReportes(dados.reportes || [])
    } catch (e) {
      setAviso(e.message)
    }
  }

  const decidirReporte = async (id, acao) => {
    const motivo = acao === 'rejeitar' ? window.prompt('Motivo da rejeição (opcional):') || '' : ''
    const r = await pedir(`/api/admin/reportes/${id}/${acao}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ motivo })
    })
    if (!r.ok) {
      const dados = await r.json()
      setAviso(dados.erro || 'Não foi possível decidir.')
      return
    }
    setAviso(acao === 'aprovar' ? 'Indicação aprovada e vaga publicada.' : 'Indicação rejeitada.')
    carregarReportes()
    carregarVagas()
  }

  useEffect(() => {
    fetch('/api/admin/sessao', { credentials: 'same-origin' })
      .then((r) => r.json())
      .then((d) => setLogado(Boolean(d.logado)))
      .catch(() => setLogado(false))
  }, [])

  useEffect(() => {
    if (logado) {
      carregarVagas()
      carregarReportes()
    }
  }, [logado])

  useEffect(() => {
    if (!logado || !mapaRef.current || mapa.current) return
    const m = new maplibregl.Map({
      container: mapaRef.current,
      style: SATELITE,
      center: [-51.006475, -29.638144],
      zoom: 17,
      // O satelite da Esri vai mais longe, mas o mapa de etiquetas usa o mesmo
      // OpenFreeMap com maxzoom 14. Teto unico para os dois mapas.
      maxZoom: 19,
      attributionControl: { compact: true }
    })
    m.on('load', () => desenharVagas(m, vagasRef.current))
    // Diagnostico opt-in, igual ao mapa publico.
    if (new URLSearchParams(window.location.search).has('debug')) {
      window.__mapaAdmin = m
    }
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    m.on('click', (evento) => {
      const { lng, lat } = evento.lngLat
      setPonto({ lat, lon: lng })
      if (marcador.current) marcador.current.remove()
      marcador.current = new maplibregl.Marker({ color: '#6fb3ff' }).setLngLat([lng, lat]).addTo(m)
      setColetando(false)
      preencherEndereco(lat, lng)
    })
    mapa.current = m
  }, [logado])

  // Pinta no mapa as vagas ja cadastradas, para enxergar o que existe antes de
  // criar outra no mesmo lugar.
  const desenharVagas = (m, lista) => {
    if (!m || !m.isStyleLoaded()) return
    const fonte = 'vagas-admin'
    const dados = {
      type: 'FeatureCollection',
      features: (lista || []).map((v) => ({
        type: 'Feature',
        properties: v,
        geometry: { type: 'Point', coordinates: [Number(v.lon), Number(v.lat)] }
      }))
    }

    if (m.getSource(fonte)) {
      m.getSource(fonte).setData(dados)
      return
    }

    m.addSource(fonte, { type: 'geojson', data: dados })
    m.addLayer({
      id: 'vagas-admin-ponto',
      type: 'circle',
      source: fonte,
      paint: {
        'circle-color': [
          'case',
          ['==', ['get', 'status'], 'em_verificacao'],
          '#7a7a7a',
          ['match', ['get', 'tipo'], 'pcd', '#1a73e8', '#b26a00']
        ],
        'circle-radius': 8,
        'circle-stroke-width': 2,
        'circle-stroke-color': '#ffffff'
      }
    })
  }

  // Descobre o endereco do ponto e joga no formulario, para nao precisar
  // copiar coordenada na mao e buscar depois.
  const preencherEndereco = async (lat, lon) => {
    setBuscandoEndereco(true)
    try {
      const r = await pedir(`/api/admin/reverso?lat=${lat}&lon=${lon}`)
      const dados = await r.json()
      if (!r.ok || !dados.endereco) return
      setForm((atual) => ({ ...atual, endereco: dados.endereco }))
      setTermo(dados.endereco)
    } catch {
      // sem endereco o marcador continua valido, so nao preenche o campo
    } finally {
      setBuscandoEndereco(false)
    }
  }

  // Marcador arrastavel: a posicao e corrigida com o dedo, sem precisar
  // acertar o clique de novo no ponto exato.
  const posicionarMarcador = (lat, lon, cor = '#ffb300') => {
    const m = mapa.current
    if (!m) return
    if (marcador.current) marcador.current.remove()
    marcador.current = new maplibregl.Marker({ color: cor, draggable: true })
      .setLngLat([lon, lat])
      .addTo(m)
    marcador.current.on('dragend', () => {
      const posicao = marcador.current.getLngLat()
      setPonto({ lat: posicao.lat, lon: posicao.lng })
      preencherEndereco(posicao.lat, posicao.lng)
    })
  }

  const editarVaga = (v) => {
    setEditando(v.id)
    setForm({
      tipo: v.tipo,
      quantidade: v.quantidade,
      endereco: v.endereco || '',
      referencia: v.referencia || ''
    })
    const alvo = { lat: Number(v.lat), lon: Number(v.lon) }
    setPonto(alvo)
    posicionarMarcador(alvo.lat, alvo.lon)
    setTermo(v.endereco || '')
    mapa.current?.flyTo({ center: [alvo.lon, alvo.lat], zoom: 18 })
    setAviso(`Editando a vaga ${v.id}. Arraste o pino para corrigir a posição.`)
  }

  const cancelarEdicao = () => {
    setEditando(null)
    setForm(ITENS_VAZIOS)
    setPonto(null)
    if (marcador.current) {
      marcador.current.remove()
      marcador.current = null
    }
    setAviso('')
  }

  const entrar = async (evento) => {
    evento.preventDefault()
    setAviso('')
    const r = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ senha })
    })
    const dados = await r.json()
    if (!r.ok) {
      setAviso(dados.erro || 'Falha no login')
      return
    }
    setSenha('')
    setLogado(true)
  }

  const buscarEndereco = async () => {
    if (termo.trim().length < 4) {
      setAviso('Digite pelo menos 4 caracteres do endereço.')
      return
    }
    setAviso('')
    setBuscando(true)
    try {
      const r = await pedir(`/api/admin/buscar?q=${encodeURIComponent(termo.trim())}`)
      const dados = await r.json()
      if (!r.ok) {
        setAviso(dados.erro || 'Busca indisponível.')
        setResultados([])
        return
      }
      setResultados(dados.resultados || [])
      if (!dados.resultados?.length) setAviso('Nenhum endereço encontrado dentro de Sapiranga e Campo Bom.')
    } catch (e) {
      setAviso(e.message)
    } finally {
      setBuscando(false)
    }
  }

  const escolherResultado = (item) => {
    setPonto({ lat: item.lat, lon: item.lon })
    setResultados([])
    if (marcador.current) marcador.current.remove()
    marcador.current = new maplibregl.Marker({ color: '#6fb3ff' }).setLngLat([item.lon, item.lat]).addTo(mapa.current)
    mapa.current.flyTo({ center: [item.lon, item.lat], zoom: 18 })
    if (!form.endereco) setForm({ ...form, endereco: item.nome.split(',').slice(0, 3).join(',') })
  }

  const salvar = async (evento) => {
    evento.preventDefault()
    if (!ponto) {
      setAviso('Clique no mapa para marcar o ponto da vaga.')
      return
    }
    const alvo = editando ? `/api/admin/vagas/${editando}` : '/api/admin/vagas'
    const metodo = editando ? 'PATCH' : 'POST'
    const r = await pedir(alvo, {
      method: metodo,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, quantidade: Number(form.quantidade), ...ponto })
    })
    const dados = await r.json()
    if (!r.ok) {
      setAviso(dados.erro || 'Não foi possível salvar')
      return
    }
    setAviso(editando ? `Vaga ${editando} atualizada.` : 'Vaga salva.')
    setEditando(null)
    setForm(ITENS_VAZIOS)
    if (marcador.current) {
      marcador.current.remove()
      marcador.current = null
    }
    setPonto(null)
    carregarVagas()
  }

  const excluir = async (id) => {
    if (!window.confirm(`Excluir a vaga ${id}?`)) return
    await pedir(`/api/admin/vagas/${id}`, { method: 'DELETE' })
    carregarVagas()
  }

  const reverificar = async (id) => {
    const r = await pedir(`/api/admin/vagas/${id}/reverificar`, { method: 'POST' })
    if (!r.ok) {
      const dados = await r.json()
      setAviso(dados.erro || 'Falha ao reverificar.')
      return
    }
    setAviso('Vaga marcada como verificada hoje e os relatos foram limpos.')
    carregarVagas()
  }

  const sair = async () => {
    await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin' })
    setLogado(false)
  }

  if (logado === null) {
    return <p className="admin-carregando">Verificando sessão…</p>
  }

  if (!logado) {
    return (
      <main className="admin-login">
        <h1>Painel do Vaga Acessível</h1>
        <form onSubmit={entrar}>
          <label htmlFor="senha">Senha do painel</label>
          <input
            id="senha"
            type="password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            autoComplete="current-password"
            required
          />
          <button type="submit">Entrar</button>
        </form>
        {aviso && <p role="alert" className="aviso">{aviso}</p>}
      </main>
    )
  }

  const streetView = ponto
    ? `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${ponto.lat},${ponto.lon}`
    : null

  return (
    <div className="admin">
      <header className="admin-topo">
        <h1>Painel</h1>
        <div className="admin-acoes">
          <a className="botao-secundario" href="/api/admin/export">Exportar GeoJSON</a>
          <button type="button" className="botao-secundario" onClick={sair}>Sair</button>
        </div>
      </header>

      <div className="admin-corpo">
        <div className="admin-mapa" ref={mapaRef} aria-label="Mapa de trabalho com imagem de satélite" />

        <form className="admin-form" onSubmit={salvar}>
          <div className="admin-busca">
            <label htmlFor="busca">Buscar endereço</label>
            <div className="linha-busca">
              <input
                id="busca"
                type="search"
                placeholder="Avenida João Corrêa, 793"
                value={termo}
                onChange={(e) => setTermo(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    buscarEndereco()
                  }
                }}
              />
              <button type="button" className="botao-secundario" onClick={buscarEndereco} disabled={buscando}>
                {buscando ? 'Buscando…' : 'Buscar'}
              </button>
            </div>
          </div>

          {resultados.length > 0 && (
            <ul className="resultados-busca">
              {resultados.map((item, indice) => (
                <li key={`${item.lat}-${item.lon}-${indice}`}>
                  <button type="button" onClick={() => escolherResultado(item)}>
                    {item.nome}
                  </button>
                </li>
              ))}
            </ul>
          )}

          <p className="dica">
            {ponto
              ? `Ponto marcado: ${ponto.lat.toFixed(6)}, ${ponto.lon.toFixed(6)}`
              : 'Clique no mapa para marcar a vaga.'}
            {buscandoEndereco ? ' Buscando o endereço deste ponto…' : ''}
          </p>

          {streetView && (
            <a className="botao-secundario" href={streetView} target="_blank" rel="noreferrer">
              Abrir Street View neste ponto
            </a>
          )}

          <label htmlFor="tipo">Tipo</label>
          <select id="tipo" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>
            <option value="pcd">Pessoa com deficiência</option>
            <option value="idoso">Idoso</option>
          </select>

          <label htmlFor="quantidade">Quantidade de vagas</label>
          <input
            id="quantidade"
            type="number"
            min="1"
            max="50"
            value={form.quantidade}
            onChange={(e) => setForm({ ...form, quantidade: e.target.value })}
          />

          <label htmlFor="endereco">Endereço</label>
          <input
            id="endereco"
            type="text"
            placeholder="Avenida João Corrêa, 793"
            value={form.endereco}
            onChange={(e) => setForm({ ...form, endereco: e.target.value })}
          />

          <label htmlFor="referencia">Referência visual</label>
          <input
            id="referencia"
            type="text"
            placeholder="em frente à farmácia"
            value={form.referencia}
            onChange={(e) => setForm({ ...form, referencia: e.target.value })}
          />

          <button type="submit" className="botao-primario">
            {editando ? 'Salvar alterações' : 'Salvar vaga'}
          </button>
          {editando && (
            <button type="button" className="botao-secundario" onClick={cancelarEdicao}>
              Cancelar edição
            </button>
          )}
          {aviso && <p role="alert" className="aviso">{aviso}</p>}
        </form>
      </div>

      {reportes.length > 0 && (
        <section className="admin-lista">
          <h2>{reportes.length} indicação(ões) aguardando conferência</h2>
          <ul>
            {reportes.map((r) => (
              <li key={`reporte-${r.id}`}>
                {r.tem_foto && (
                  <img
                    className="foto-reporte"
                    src={`/api/admin/reportes/${r.id}/foto`}
                    alt="Foto enviada na indicação"
                  />
                )}
                <span className={r.tipo === 'pcd' ? 'etiqueta pcd' : 'etiqueta idoso'}>
                  {r.tipo === 'pcd' ? 'PCD' : 'Idoso'}
                </span>
                <span className="lista-endereco">
                  {r.quantidade}x · {r.endereco || 'sem endereço'}
                  {r.referencia ? ` · ${r.referencia}` : ''}
                  {r.comentario ? ` · "${r.comentario}"` : ''}
                </span>
                <span className="lista-meta">
                  {Number(r.lat).toFixed(5)}, {Number(r.lon).toFixed(5)}
                </span>
                <button type="button" className="botao-primario" onClick={() => decidirReporte(r.id, 'aprovar')}>
                  Aprovar
                </button>
                <button type="button" className="botao-perigo" onClick={() => decidirReporte(r.id, 'rejeitar')}>
                  Rejeitar
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="admin-lista">
        <h2>{vagas.length} vaga(s) cadastrada(s)</h2>
        <ul>
          {vagas.map((v) => (
            <li key={v.id}>
              <span className={v.tipo === 'pcd' ? 'etiqueta pcd' : 'etiqueta idoso'}>
                {v.tipo === 'pcd' ? 'PCD' : 'Idoso'}
              </span>
              <span className="lista-endereco">{v.endereco || 'sem endereço'}</span>
              <span className="lista-meta">
                {v.quantidade}x · {v.fonte} · {String(v.verificado_em).slice(0, 10)}
              </span>
              {v.status === 'em_verificacao' && <span className="etiqueta alerta">em verificação</span>}
              {v.status === 'em_verificacao' && (
                <button type="button" className="botao-secundario" onClick={() => reverificar(v.id)}>
                  Reverificar
                </button>
              )}
              <button
                type="button"
                className={editando === v.id ? 'botao-primario' : 'botao-secundario'}
                onClick={() => editarVaga(v)}
              >
                {editando === v.id ? 'Editando' : 'Editar'}
              </button>
              <button type="button" className="botao-perigo" onClick={() => excluir(v.id)}>
                Excluir
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
