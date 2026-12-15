# Imagen de la Zapatería Don David (dueño: backend/11). Ver docs/despliegue.md.
#
#   docker compose up -d --build          (o: npm run levantar)
#
# Etapas:
#   dependencias  → npm ci --omit=dev (solo producción). bcrypt trae binario para musl (Alpine):
#                   no hace falta instalar compiladores.
#   desarrollo    → todas las dependencias (nodemon) para el perfil "desarrollo" de docker-compose.yml.
#   final         → node:20-alpine, NODE_ENV=production, usuario sin privilegios (node), HEALTHCHECK.

# ── 1. Dependencias de producción ────────────────────────────────────────────────────────────────
FROM node:20-alpine AS dependencias
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# ── 2. Desarrollo (perfil "desarrollo": recarga con nodemon y código montado) ────────────────────
FROM node:20-alpine AS desarrollo
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund && npm cache clean --force
COPY src ./src
COPY db ./db
COPY docs/contratos ./docs/contratos
COPY docs/datos-semilla.json ./docs/datos-semilla.json
RUN mkdir -p /app/almacen/fotos && chown -R node:node /app/almacen
USER node
ENV NODE_ENV=development PUERTO=3000
EXPOSE 3000
CMD ["npm", "run", "dev"]

# ── 3. Imagen final ──────────────────────────────────────────────────────────────────────────────
FROM node:20-alpine AS final
WORKDIR /app
ENV NODE_ENV=production \
    PUERTO=3000 \
    MODO_DATOS=postgres \
    RUTA_FOTOS=/app/almacen/fotos

# Solo lo necesario: dependencias de producción, código, migraciones/semilla y el contrato OpenAPI
# (lo sirven GET /api/v1/openapi.yaml y /api/v1/docs; D09-6). Todo queda de root y solo lectura para "node".
COPY --from=dependencias /app/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY src ./src
COPY db ./db
COPY docs/contratos ./docs/contratos
COPY docs/datos-semilla.json ./docs/datos-semilla.json

# Única carpeta con escritura: las fotos (volumen "fotos"). Se crea con dueño "node" para que el
# volumen nombrado herede ese dueño la primera vez.
RUN mkdir -p /app/almacen/fotos && chown -R node:node /app/almacen

USER node
EXPOSE 3000

# La salud responde 200 solo si la base responde (503 si no). Sin curl: se usa el propio Node.
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PUERTO||3000)+'/api/v1/salud').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

# Migra (idempotente) y arranca. "exec" deja a Node como proceso principal para recibir SIGTERM.
CMD ["sh", "-c", "node db/migrar.js && exec node src/servidor.js"]
