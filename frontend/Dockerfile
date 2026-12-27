FROM dhi.io/node:26.15.1-2-debian13-dev AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM dhi.io/nginx:1.31.11-debian13
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
# The base image already runs as this non-root user; stated here so scanners and reviewers can see it.
USER 65532
EXPOSE 8080
