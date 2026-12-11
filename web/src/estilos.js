export const ESTILO_VETORIAL = 'https://tiles.openfreemap.org/styles/liberty'

// Imagem de satelite da Esri: vai ate z18 com detalhe real, que e o que
// permite conferir calcada e guia rebaixada.
export const SATELITE = {
  version: 8,
  sources: {
    esri: {
      type: 'raster',
      tiles: [
        'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
      ],
      tileSize: 256,
      maxzoom: 18,
      attribution: 'Imagens: Esri, Maxar, Earthstar Geographics'
    }
  },
  layers: [{ id: 'satelite', type: 'raster', source: 'esri' }]
}

// O estilo do OpenFreeMap corta todas as camadas em zoom 14. Acima disso o
// mapa nao "perde o dado": ele para de desenhar qualquer camada. Removendo o
// corte, a camada continua sendo desenhada com o tile 14 esticado (overzoom).
export function semCorteDeZoom(estilo) {
  const copia = JSON.parse(JSON.stringify(estilo))
  for (const camada of copia.layers || []) {
    if (typeof camada.maxzoom === 'number' && camada.maxzoom <= 14) {
      delete camada.maxzoom
    }
  }
  return copia
}
