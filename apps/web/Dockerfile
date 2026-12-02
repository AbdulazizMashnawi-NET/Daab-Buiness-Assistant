# Build from the repository root (npm workspaces + shared packages):
#   docker build -f apps/web/Dockerfile -t daab-web .
FROM node:22-slim
WORKDIR /app

COPY . .
RUN npm install --legacy-peer-deps
# Tokens + production bundle into apps/web/dist
RUN npm run build

ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080
WORKDIR /app/apps/web
CMD ["npm", "start"]
