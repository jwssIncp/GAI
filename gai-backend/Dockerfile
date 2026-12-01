FROM node:24-alpine AS deps
WORKDIR /app
# python3/make/g++: o sqlite3 (só testes) compila se não achar binário pronto para Alpine;
# py3-setuptools traz o distutils que o node-gyp antigo do sqlite3 exige.
# Ficam só neste estágio; a imagem de produção parte de outra base.
RUN apk add --no-cache libc6-compat python3 py3-setuptools make g++
COPY package.json package-lock.json ./
COPY vendor ./vendor
RUN npm ci

FROM deps AS build
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine AS production
WORKDIR /app
ENV NODE_ENV=production
RUN apk add --no-cache dumb-init
RUN addgroup -S gai && adduser -S gai -G gai

COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY scripts/data-source.prod.cjs ./scripts/data-source.prod.cjs
# Release/retention mutual exclusion (MySQL named lock), see package.json.
COPY scripts/with-db-lock.cjs ./scripts/with-db-lock.cjs
COPY scripts/docker-entrypoint.prod.sh ./scripts/docker-entrypoint.prod.sh

RUN chmod +x ./scripts/docker-entrypoint.prod.sh \
  && chown -R gai:gai /app

USER gai
EXPOSE 3000

ENTRYPOINT ["dumb-init", "--"]
CMD ["./scripts/docker-entrypoint.prod.sh"]

FROM deps AS dev
RUN apk add --no-cache bash netcat-openbsd
COPY . .
EXPOSE 3000
ENTRYPOINT ["bash", "scripts/docker-entrypoint.sh"]
