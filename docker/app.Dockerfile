# Python with the C++ library, Ruby and the built React screens
FROM node:22-slim AS screens
WORKDIR /app
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend .
RUN npm run build

FROM python:3.13-slim AS cpp
RUN apt-get update && apt-get install -y --no-install-recommends g++ libc6-dev
WORKDIR /cpp
COPY backend/cpp .
RUN mkdir -p build && c++ -std=c++17 -O2 -shared -fPIC outlook.cpp -o build/libdst_outlook.so

FROM python:3.13-slim
RUN apt-get update && apt-get install -y --no-install-recommends ruby libstdc++6 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backend/python backend/python
COPY backend/ruby backend/ruby
COPY --from=cpp /cpp/build backend/cpp/build
COPY --from=screens /app/dist frontend/dist
RUN pip install --no-cache-dir -r backend/python/requirements.txt && useradd -m dst && mkdir data && chown dst data
USER dst
WORKDIR /app/backend/python
CMD ["uvicorn", "dst.app:app", "--host", "0.0.0.0", "--port", "8000"]
