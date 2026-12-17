# Docker Hardened Images, pinned by digest: a pull needs `docker login dhi.io`.
# Bump the digests for OS fixes and rescan the image with Trivy.
FROM dhi.io/node:24.22.3-debian13-dev@sha256:75d0a7b74a0b0a1c1d4ade58f26405c79120b3e2477f4f3c9e49e7ce830246ef AS build

WORKDIR /app
COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile --non-interactive

COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
COPY encryptor ./encryptor
RUN yarn build && mkdir -p /out/encryptor/input /out/encryptor/output

# The platform pipeline passes the build args; a build without them, such as
# the release build, writes `dev`. The app reads branch and commit at start.
ARG BUILD_VERSION=dev
ARG BUILD_BRANCH=dev
ARG BUILD_COMMIT=dev
COPY scripts/write-build-info.js ./scripts/
RUN node scripts/write-build-info.js

FROM dhi.io/node:24.22.3-debian13-dev@sha256:75d0a7b74a0b0a1c1d4ade58f26405c79120b3e2477f4f3c9e49e7ce830246ef AS production-dependencies

WORKDIR /app
COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile --non-interactive --production=true \
    && yarn cache clean

FROM dhi.io/node:24.22.3-debian13@sha256:873f89d5345578fe721ce9329924aea5e76028930eb18fa9cd59d036468fc693 AS runtime

ENV NODE_ENV=production
WORKDIR /app
COPY --from=production-dependencies /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
# Volume mount points for dist/encryptor/encrypt.js, which reads and writes
# encryptor/input and encryptor/output relative to /app as the node user.
COPY --from=build --chown=1000:1000 /out/encryptor ./encryptor
COPY --from=build /app/build-info.json ./

# The same ids as the node user of the base image
USER 1000:1000

# The base image has no wget or curl, so the check uses node itself
HEALTHCHECK --interval=60s --timeout=10s --retries=3 \
    CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.HTTP_PORT || 8989}/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

CMD ["node", "dist/src/index.js"]
