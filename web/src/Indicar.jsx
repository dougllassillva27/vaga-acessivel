import { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'

const ESTILO = 'https://tiles.openfreemap.org/styles/liberty'
const CENTRO = [-51.0574, -29.6795]

export default function Indicar() {
  const mapaRef = useRef(null)
  const mapa = useRef(null)
  const marcador = useRef(null)
  const [ponto, setPonto] = useState(null)
  const [form, setForm] = useState({
    tipo: 'pcd',
    quantidade: 1,
    endereco: '',
    referencia: '',
    comentario: '',
    site: ''
  })
  const [foto, setFoto] = useState(null)
  const [estado, setEstado] = useState('editando')
  const [mensagem, setMensagem] = useState('')

  useEffect(() => {
    const m = new maplibregl.Map({
      container: mapaRef.current,
      style: ESTILO,
      center: CENTRO,
      zoom: 15,
      attributionControl: { compact: true }
    })
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    m.addControl(
      new maplibregl.GeolocateControl({ trackUserLocation: false, showAccuracyCircle: false }),
      'top-right'
    )
    m.on('click', (evento) => marcar(evento.lngLat.lng, evento.lngLat.lat))
    mapa.current = m
    return () => m.remove()
  }, [])

  const marcar = (lng, lat) => {
    setPonto({ lat, lon: lng })
    if (marcador.current) marcador.current.remove()
    marcador.current = new maplibregl.Marker({ color: '#6fb3ff', draggable: true })
      .setLngLat([lng, lat])
      .addTo(mapa.current)
  }

  const enviar = async (evento) => {
    evento.preventDefault()
    if (!ponto) {
      setMensagem('Marque o ponto da vaga no mapa antes de enviar.')
      return
    }
    setEstado('enviando')
    setMensagem('')

    const dados = new FormData()
    for (const [chave, valor] of Object.entries(form)) dados.append(chave, String(valor))
    dados.append('lat', String(ponto.lat))
    dados.append('lon', String(ponto.lon))
    if (foto) dados.append('foto', foto)

    try {
      const resposta = await fetch('/api/reportes', { method: 'POST', body: dados })
      const corpo = await resposta.json()
      if (!resposta.ok) {
        setEstado('editando')
        setMensagem(corpo.erro || 'Não foi possível enviar a indicação.')
        return
      }
      setEstado('sucesso')
      setMensagem(corpo.mensagem)
    } catch {
      setEstado('editando')
      setMensagem('Falha de conexão. Tente novamente.')
    }
  }

  if (estado === 'sucesso') {
    return (
      <main className="indicar indicar-fim">
        <h1>Indicação recebida</h1>
        <p>{mensagem}</p>
        <p className="dica">A vaga entra no mapa depois da conferência, para ninguém cadastrar lugar errado.</p>
        <a className="botao-primario" href="/">Voltar ao mapa</a>
      </main>
    )
  }

  return (
    <main className="indicar">
      <header className="topo">
        <h1>Indicar uma vaga</h1>
        <p>Vaga reservada para PCD ou idoso que ainda não está no mapa.</p>
      </header>

      <div className="indicar-mapa" ref={mapaRef} aria-label="Mapa para marcar a vaga" />

      <form className="admin-form" onSubmit={enviar}>
        <p className="dica">
          {ponto
            ? `Ponto marcado: ${ponto.lat.toFixed(5)}, ${ponto.lon.toFixed(5)}. Arraste o pino para ajustar.`
            : 'Toque no mapa no lugar da vaga, ou use o botão de localização.'}
        </p>

        <fieldset className="grupo">
          <legend>Tipo da vaga</legend>
          <div className="filtros">
            {[
              { id: 'pcd', rotulo: 'Pessoa com deficiência' },
              { id: 'idoso', rotulo: 'Idoso' }
            ].map((opcao) => (
              <button
                key={opcao.id}
                type="button"
                className={form.tipo === opcao.id ? 'filtro ativo' : 'filtro'}
                aria-pressed={form.tipo === opcao.id}
                onClick={() => setForm({ ...form, tipo: opcao.id })}
              >
                {opcao.rotulo}
              </button>
            ))}
          </div>
        </fieldset>

        <label htmlFor="quantidade">Quantas vagas</label>
        <input
          id="quantidade"
          type="number"
          min="1"
          max="20"
          value={form.quantidade}
          onChange={(e) => setForm({ ...form, quantidade: e.target.value })}
        />

        <label htmlFor="endereco">Endereço (opcional)</label>
        <input
          id="endereco"
          type="text"
          placeholder="Avenida Brasil, 500"
          value={form.endereco}
          onChange={(e) => setForm({ ...form, endereco: e.target.value })}
        />

        <label htmlFor="referencia">Referência (opcional)</label>
        <input
          id="referencia"
          type="text"
          placeholder="em frente à farmácia"
          value={form.referencia}
          onChange={(e) => setForm({ ...form, referencia: e.target.value })}
        />

        <label htmlFor="foto">Foto da vaga (opcional, até 4 MB)</label>
        <input
          id="foto"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => setFoto(e.target.files?.[0] || null)}
        />

        <label htmlFor="comentario">Observação (opcional)</label>
        <textarea
          id="comentario"
          rows="3"
          maxLength="500"
          value={form.comentario}
          onChange={(e) => setForm({ ...form, comentario: e.target.value })}
        />

        <div className="armadilha" aria-hidden="true">
          <label htmlFor="site">Não preencha este campo</label>
          <input
            id="site"
            type="text"
            tabIndex="-1"
            autoComplete="off"
            value={form.site}
            onChange={(e) => setForm({ ...form, site: e.target.value })}
          />
        </div>

        <button type="submit" className="botao-primario" disabled={estado === 'enviando'}>
          {estado === 'enviando' ? 'Enviando…' : 'Enviar indicação'}
        </button>

        {mensagem && <p role="alert" className="aviso">{mensagem}</p>}
      </form>
    </main>
  )
}
