FROM python:3.13-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-rus tesseract-ocr-eng && rm -rf /var/lib/apt/lists/*
RUN mkdir data && chown 10001:10001 data
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY briefing.py policies.py pilot.py server.py workspace.py operations.py gateway.py personal.py coordination.py knowledge.py extract.py control.py governance.py maintenance.py conversations.py orchestration.py .
COPY static ./static
USER 10001:10001
ENV BIND=0.0.0.0 PYTHONDONTWRITEBYTECODE=1
EXPOSE 8765
CMD ["python", "workspace.py"]
