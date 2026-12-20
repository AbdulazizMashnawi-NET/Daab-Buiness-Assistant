# Build from the repository root (npm workspaces + shared packages):
#   docker build -f apps/web/Dockerfile -t daab-web .
# What stays out of the image: .dockerignore at the root, copied in Dockerfile.dockerignore here.
FROM node:22-slim
WORKDIR /app

COPY . .
# The lockfile is written on Windows and npm then skips the Linux native bindings (rolldown, ...):
# https://github.com/npm/cli/issues/4828. So the image resolves again from package.json, which means
# versions are not pinned here. Drop the `rm` once the lockfile lists the Linux packages.
RUN rm -f package-lock.json && npm install --legacy-peer-deps

# Vite writes these into the browser bundle, so they are public and fixed at build time. Declared
# after the install so changing one does not reinstall. Firebase's public settings come from
# apps/web/firebase-config.json, not from variables.
ARG VITE_TURNSTILE_SITE_KEY
ARG VITE_PUBLIC_HOST
ARG VITE_ENABLE_AGENT
ARG VITE_DAUOB_ENDPOINT
ARG VITE_DOCUMENT_ANALYSIS_ENDPOINT
# Tokens + production bundle into apps/web/dist
RUN npm run build

ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080
WORKDIR /app/apps/web
CMD ["npm", "start"]
