FROM python:3.12-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
RUN apt-get update && apt-get install -y --no-install-recommends redis-server \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --uid 10001 fabric && install -d -o fabric -g fabric /data
WORKDIR /app/backend
COPY backend/requirements.txt ./
COPY backend/generation/requirements.txt generation/
COPY backend/config_parser/requirements.txt config_parser/
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ ./
COPY frontend/dist/ /app/frontend/dist/
USER fabric
CMD ["python", "serve.py"]
