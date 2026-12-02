# A reference image for the container sandbox of Devyard.
# Devyard mounts its own folder and runs the agent worker on the node of this image.
# Build it with the version of Claude Code that the claude-code provider runs:
#   docker build -f docker/agent.Dockerfile --build-arg CLAUDE_CODE_VERSION=<version> -t devyard-agent:local .
FROM node:22-bookworm-slim

ARG CLAUDE_CODE_VERSION

RUN apt-get update \
  && apt-get install --yes --no-install-recommends git ca-certificates openssh-client \
  && rm -rf /var/lib/apt/lists/*

RUN corepack enable \
  && test -n "${CLAUDE_CODE_VERSION}" \
  && npm install --global "@anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}"

ENV HOME=/tmp
