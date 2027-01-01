FROM python:3.13-slim
WORKDIR /app
RUN mkdir data && chown 10001:10001 data
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY server.py workspace.py operations.py gateway.py personal.py coordination.py knowledge.py extract.py .
COPY static ./static
USER 10001:10001
ENV BIND=0.0.0.0 PYTHONDONTWRITEBYTECODE=1
EXPOSE 8765
CMD ["python", "workspace.py"]
