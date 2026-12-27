FROM dhi.io/node:26.15.1-2-debian13-dev AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM dhi.io/node:26.15.1-2-debian13
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/db ./db
# The base image already runs as this non-root user; stated here so scanners and reviewers can see it.
USER 1000
EXPOSE 3000
CMD ["node", "dist/main.js"]
