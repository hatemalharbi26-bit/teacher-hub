FROM oven/bun:1.3
WORKDIR /app
COPY package.json ./
RUN bun install --production
COPY server.ts index.html ./
ENV NODE_ENV=production
EXPOSE 10000
CMD ["bun", "run", "server.ts"]
