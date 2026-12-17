# Stage 1: Build Angular with the Node.js major version specified in .nvmrc.
FROM node:24-alpine AS bau
WORKDIR /bau
ENV HUSKY=0 \
    NG_CLI_ANALYTICS=false \
    CI=true
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ARG KOMPAKT_BUILD_REVISION
ENV KOMPAKT_BUILD_REVISION=$KOMPAKT_BUILD_REVISION
RUN npm run build -- --configuration production

# Stage 2: Serve the Angular build. docker/40-app-config.sh generates the runtime
# configuration at startup so the same image can serve different environments.
FROM nginx:1.27-alpine
RUN apk add --no-cache jq
COPY docker/nginx-default.conf /etc/nginx/conf.d/default.conf
COPY docker/40-app-config.sh /docker-entrypoint.d/40-app-config.sh
COPY --from=bau /bau/dist/kompakt/browser /usr/share/nginx/html
COPY docker/robots.txt /usr/share/nginx/html/robots.txt
RUN chmod 0755 /docker-entrypoint.d/40-app-config.sh
EXPOSE 80
