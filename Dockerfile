#
# telegram-stars-miniapp: static SPA served by nginx, proxying /service to the
# telegram-stars-service backend.
#   docker build -f telegram-stars-miniapp/Dockerfile -t serviceconstructor-telegram-stars-miniapp:latest telegram-stars-miniapp/
#
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
