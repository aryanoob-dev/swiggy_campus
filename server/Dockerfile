FROM node:20-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
USER node
EXPOSE 5000
# bootstrap.js prepares the database (never wipes it), then the API starts.
CMD ["sh", "-c", "node bootstrap.js && node index.js"]
