FROM node:24-alpine

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY src ./src

USER node
EXPOSE 8400
CMD ["node", "src/server.js"]
