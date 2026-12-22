FROM node:22-slim AS painel
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.13-slim
RUN apt-get update && apt-get install -y --no-install-recommends iputils-ping \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home app && mkdir /data && chown app /data
WORKDIR /app
COPY backend/ ./
RUN pip install --no-cache-dir .
COPY --from=painel /app/dist /painel
ENV NETMONITOR_STATIC_DIR=/painel NETMONITOR_DATABASE_URL=sqlite:////data/netmonitor.db
USER app
EXPOSE 8000
HEALTHCHECK CMD python -c "import urllib.request as u; u.urlopen('http://localhost:8000/api/health')"
CMD ["uvicorn", "netmonitor.main:app", "--host", "0.0.0.0", "--port", "8000"]
