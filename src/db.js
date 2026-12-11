import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const { Pool } = pg
const __dirname = path.dirname(fileURLToPath(import.meta.url))

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  connectionTimeoutMillis: 5000
})

export async function migrate() {
  await pool.query(`
    create table if not exists vagas (
      id              serial primary key,
      tipo            text not null check (tipo in ('pcd', 'idoso')),
      quantidade      integer not null default 1 check (quantidade > 0),
      endereco        text,
      referencia      text,
      lat             double precision not null,
      lon             double precision not null,
      fonte           text not null default 'manual',
      status          text not null default 'verificada',
      verificado_em   date not null default current_date,
      criado_em       timestamptz not null default now()
    )
  `)
  await pool.query('create index if not exists vagas_lat_lon_idx on vagas (lat, lon)')
}

export async function seedIfEmpty() {
  const { rows } = await pool.query('select count(*)::int as total from vagas')
  if (rows[0].total > 0) return 0

  const arquivo = path.join(__dirname, '..', 'vagas.geojson')
  if (!fs.existsSync(arquivo)) return 0

  const colecao = JSON.parse(fs.readFileSync(arquivo, 'utf8'))
  let inseridas = 0

  for (const feature of colecao.features) {
    const [lon, lat] = feature.geometry.coordinates
    const p = feature.properties
    await pool.query(
      `insert into vagas (tipo, quantidade, endereco, referencia, lat, lon, fonte, status, verificado_em)
       values ($1, $2, $3, $4, $5, $6, $7, $8, coalesce($9, current_date))`,
      [
        p.tipo,
        p.quantidade ?? 1,
        p.endereco ?? null,
        p.referencia ?? null,
        lat,
        lon,
        p.fonte ?? 'seed',
        p.status ?? 'verificada',
        p.verificado_em ?? null
      ]
    )
    inseridas += 1
  }

  return inseridas
}
