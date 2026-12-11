import fs from 'node:fs'
import path from 'node:path'
import { pool } from './db.js'

const { rows } = await pool.query(
  `select tipo, quantidade, endereco, referencia, lat, lon, fonte, status, verificado_em
     from vagas where status <> 'removida' order by id`
)

const geojson = {
  type: 'FeatureCollection',
  gerado_em: new Date().toISOString(),
  features: rows.map((v) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [v.lon, v.lat] },
    properties: {
      tipo: v.tipo,
      quantidade: v.quantidade,
      endereco: v.endereco,
      referencia: v.referencia,
      fonte: v.fonte,
      status: v.status,
      verificado_em: v.verificado_em
    }
  }))
}

const destino = path.join(process.cwd(), 'vagas.geojson')
fs.writeFileSync(destino, JSON.stringify(geojson, null, 2) + '\n')
console.log(`${geojson.features.length} vagas exportadas para ${destino}`)
await pool.end()
