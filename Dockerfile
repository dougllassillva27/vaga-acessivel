FROM node:24-alpine AS build

WORKDIR /app
COPY package.json ./
RUN npm install
COPY vite.config.js ./
COPY web ./web
RUN npm run build

FROM node:24-alpine

WORKDIR /app
ENV NODE_ENV=production

COPY package.json ./
RUN npm install --omit=dev

COPY src ./src
COPY vagas.geojson ./
COPY --from=build /app/dist ./public

RUN mkdir -p /app/data/fotos && chown -R node:node /app/data /app/vagas.geojson

USER node
EXPOSE 8400
CMD ["node", "src/server.js"]
