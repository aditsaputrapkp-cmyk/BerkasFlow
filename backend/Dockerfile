FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends libreoffice-writer libreoffice-impress fonts-dejavu-core fonts-liberation fonts-crosextra-carlito && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py markdown_export.py ./
RUN useradd --create-home studio
USER studio
ENV HOME=/home/studio
EXPOSE 8000
CMD ["sh", "-c", "exec uvicorn app:app --host 0.0.0.0 --port \"${PORT:-8000}\" --limit-concurrency \"${BERKASFLOW_CONCURRENCY:-12}\""]
