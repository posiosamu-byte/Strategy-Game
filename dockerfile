FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY server.js multiplayer.js ./
COPY src/map/maatiedot.js ./src/map/maatiedot.js

EXPOSE 3000

CMD ["npm", "start"]