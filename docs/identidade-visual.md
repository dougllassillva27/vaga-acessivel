# Identidade - Mapa de vagas preferenciais

- `icon.svg` / `icon-512.png` / `icon-192.png`: icone principal (pin + vaga + PCD em azul + idoso em ambar)
- `favicon.svg` / `favicon.ico` / `favicon-32.png` / `favicon-16.png`: versao simplificada para aba do navegador (pin + P), legivel em tamanho pequeno
- `apple-touch-icon.png`: 180x180, fundo opaco
- `og-image.png`: 1200x630, imagem de compartilhamento (WhatsApp, redes sociais)

## No HTML

```html
<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:image" content="https://SEU-DOMINIO/og-image.png">
<meta name="twitter:card" content="summary_large_image">
```
