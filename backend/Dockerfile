# Build context: repository root. Authored for local Docker use; not executed in
# the development environment (Docker was not available there).
FROM python:3.12-slim AS engine-builder

RUN apt-get update \
    && apt-get install -y --no-install-recommends g++ cmake ninja-build \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /src
COPY engine ./engine
RUN cmake -S engine -B engine/build -G Ninja \
        -DCMAKE_BUILD_TYPE=Release \
        -DMINIOS_BUILD_TESTS=OFF \
    && cmake --build engine/build

FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    MINIOS_ENGINE_PATH=/opt/minios/minios-engine \
    MINIOS_DATABASE_URL=sqlite:////data/minios.db

WORKDIR /app
COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/app ./app
COPY --from=engine-builder /src/engine/build/minios-engine /opt/minios/minios-engine
RUN mkdir -p /data

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
