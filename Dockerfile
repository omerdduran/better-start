# syntax=docker/dockerfile:1
FROM node:24.22.3-alpine AS build
WORKDIR /app
# The build script uses only Node builtins, so no npm install is required.
COPY package.json LICENSE ./
COPY scripts ./scripts
COPY manifests ./manifests
COPY src ./src
RUN node scripts/build.mjs web

FROM nginx:1.27-alpine
COPY --from=build /app/dist/web /usr/share/nginx/html
EXPOSE 80
