# One container: the Express API plus the built React website (served by the API).
# Build:  docker build -t elevated-aquarium \
#           --build-arg VITE_FIREBASE_API_KEY=... --build-arg VITE_FIREBASE_AUTH_DOMAIN=... \
#           --build-arg VITE_FIREBASE_PROJECT_ID=... --build-arg VITE_FIREBASE_APP_ID=... .
# The VITE_FIREBASE_* values are the public web-app config from the Firebase console,
# not secrets. Server secrets (service account, SMTP) are runtime env vars only.

FROM node:22-slim AS web
WORKDIR /app/frontend
ARG VITE_FIREBASE_API_KEY
ARG VITE_FIREBASE_AUTH_DOMAIN
ARG VITE_FIREBASE_PROJECT_ID
ARG VITE_FIREBASE_APP_ID
ENV VITE_AUTH_MODE=firebase \
    VITE_API_BASE_URL= \
    VITE_FIREBASE_API_KEY=$VITE_FIREBASE_API_KEY \
    VITE_FIREBASE_AUTH_DOMAIN=$VITE_FIREBASE_AUTH_DOMAIN \
    VITE_FIREBASE_PROJECT_ID=$VITE_FIREBASE_PROJECT_ID \
    VITE_FIREBASE_APP_ID=$VITE_FIREBASE_APP_ID
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM node:22-slim AS api
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci
COPY backend/ ./
RUN npm run build && npm prune --omit=dev

FROM node:22-slim
ENV NODE_ENV=production \
    PORT=8080 \
    STORE=rtdb \
    AUTH_MODE=firebase \
    SERVE_WEB_DIR=/app/web
WORKDIR /app/backend
COPY --from=api /app/backend/node_modules ./node_modules
COPY --from=api /app/backend/dist ./dist
COPY --from=api /app/backend/package.json ./
COPY --from=web /app/frontend/dist /app/web
USER node
EXPOSE 8080
CMD ["node", "dist/src/index.js"]
