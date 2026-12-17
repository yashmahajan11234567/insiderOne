# Dockerfile for the Saved Jobs job board.
# Multi-stage is unnecessary for this zero-dependency Node app; a single
# production stage keeps the image small and the build fast.
FROM node:20-alpine

WORKDIR /app

# Copy only production-necessary files. package.json has zero dependencies,
# so no npm install is required — keeping the image small and deterministic.
COPY server.js ./
COPY lib/ ./lib/
COPY jobs.json ./
COPY public/ ./public/
COPY package.json ./

# Expose the application port.
EXPOSE 3000

# Volume for persisted saved jobs across container restarts.
VOLUME ["/app/saved.json"]

# Non-root runtime user.
RUN addgroup -S appgroup && adduser -S appuser -G appgroup
USER appuser

# Health check: the app responds on /api/saved with 200 when healthy.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/api/saved || exit 1

CMD ["node", "server.js"]
