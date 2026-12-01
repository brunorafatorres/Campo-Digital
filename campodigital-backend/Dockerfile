FROM node:22-bookworm-slim

ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY migrations ./migrations
COPY public ./public
COPY src ./src
COPY scripts ./scripts

EXPOSE 3000
CMD ["npm", "start"]
