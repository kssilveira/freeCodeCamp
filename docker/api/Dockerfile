FROM node:26.14.0-bookworm@sha256:9f86aa4ebc43c4d83c6c53ed61ec5b969a5204c6c59af9ff36a1d566b9b6218f AS pnpm-base
# global installs need root permissions, so have to happen before we switch to
# the node user
RUN --mount=type=bind,source=package.json,target=/tmp/package.json \
    npm i -g "pnpm@$(node -p 'require("/tmp/package.json").packageManager.split("@")[1]')"

FROM pnpm-base AS builder
# TODO(o11y): re-enable Sentry source maps + release marking in a follow-up PR
# (needs a stable release-id scheme). See .scratchpad/o11y-cutover-review-2026-07-10.md
# RUN npm i -g @sentry/cli@3.6.0
# node images create a non-root user that we can use
USER node
WORKDIR /home/node/build

# Copy lockfile and workspace manifests first so dependency installation
# stays cached across source-only changes.
COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY --chown=node:node api/package.json api/
COPY --chown=node:node client/package.json client/
COPY --chown=node:node curriculum/package.json curriculum/
COPY --chown=node:node e2e/package.json e2e/
COPY --chown=node:node packages/challenge-builder/package.json packages/challenge-builder/
COPY --chown=node:node packages/challenge-linter/package.json packages/challenge-linter/
COPY --chown=node:node packages/oxlint-config/package.json packages/oxlint-config/
COPY --chown=node:node packages/shared/package.json packages/shared/
COPY --chown=node:node tools/challenge-helper-scripts/package.json tools/challenge-helper-scripts/
COPY --chown=node:node tools/challenge-parser/package.json tools/challenge-parser/
COPY --chown=node:node tools/client-plugins/browser-scripts/package.json tools/client-plugins/browser-scripts/
COPY --chown=node:node tools/client-plugins/gatsby-source-challenges/package.json tools/client-plugins/gatsby-source-challenges/
COPY --chown=node:node tools/daily-challenges/package.json tools/daily-challenges/
COPY --chown=node:node tools/scripts/seed/package.json tools/scripts/seed/
COPY --chown=node:node tools/scripts/seed-exams/package.json tools/scripts/seed-exams/

RUN pnpm config set --location=project dedupe-peer-dependents false
# While we want to ignore scripts generally, we do need to generate the prisma
# client.
RUN pnpm install --frozen-lockfile --ignore-scripts -F=@freecodecamp/api... -F=./tools/challenge-parser... -F=.

COPY --chown=node:node api/prisma.config.ts api/
COPY --chown=node:node api/prisma/ api/prisma/
RUN cd api && pnpm prisma generate

COPY --chown=node:node turbo.json tsconfig-base.json sample.env ./
COPY --chown=node:node packages/ packages/
COPY --chown=node:node tools/ tools/
# TODO: AFAIK it's just the intro translations. Those should be folded into the
# curriculum and then we can remove this.
COPY --chown=node:node client/i18n/ client/i18n/
COPY --chown=node:node curriculum/ curriculum/
COPY --chown=node:node api/ api/

# The api needs to source curriculum.json and the build process relies on the
# following env vars.
ARG SHOW_UPCOMING_CHANGES=false
ENV SHOW_UPCOMING_CHANGES=$SHOW_UPCOMING_CHANGES
ARG CURRICULUM_LOCALE=english
ENV CURRICULUM_LOCALE=$CURRICULUM_LOCALE

RUN pnpm turbo -F=@freecodecamp/api build

# TODO(o11y): re-enable in the source-maps follow-up PR
# RUN sentry-cli sourcemaps inject api/dist

FROM pnpm-base AS deps
WORKDIR /home/node/build
COPY --chown=node:node pnpm*.yaml package.json ./
COPY --chown=node:node api/package.json api/
COPY --chown=node:node packages/shared/package.json packages/shared/

# Weirdly this config does not seem necessary for the new api (the same number
# of deps are installed in both cases), but I'm including it just for
# consistency.
RUN pnpm config set --location=project dedupe-peer-dependents false
RUN pnpm install --prod --ignore-scripts -F=api -F=packages/shared --frozen-lockfile
COPY --chown=node:node api/prisma.config.ts api/
COPY --chown=node:node api/prisma/ api/prisma/
RUN cd api && pnpm dlx prisma@$(node -p 'require("./package.json").devDependencies.prisma') generate

FROM node:26.14.0-bookworm@sha256:9f86aa4ebc43c4d83c6c53ed61ec5b969a5204c6c59af9ff36a1d566b9b6218f
USER node
WORKDIR /home/node/fcc
COPY --from=builder --chown=node:node /home/node/build/api/dist/ ./
COPY --from=builder --chown=node:node /home/node/build/api/package.json api/
COPY --from=builder --chown=node:node /home/node/build/curriculum/generated/curriculum.json curriculum/generated/
COPY --from=builder --chown=node:node /home/node/build/packages/ packages/

COPY --from=deps --chown=node:node /home/node/build/node_modules/ node_modules/
COPY --from=deps --chown=node:node /home/node/build/api/node_modules/ api/node_modules/

CMD ["node", "api/src/server.js"]
