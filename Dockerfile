# The whole of DST Finance in one container: Render and Docker Desktop both use this file.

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

FROM eclipse-temurin:21-jdk AS java
WORKDIR /java
COPY backend/java/Reports.java .
RUN javac -d build Reports.java

FROM mcr.microsoft.com/dotnet/sdk:8.0 AS csharp
WORKDIR /csharp
COPY backend/csharp .
RUN dotnet publish -c Release -o out

FROM python:3.13-slim
RUN apt-get update && apt-get install -y --no-install-recommends ruby libstdc++6 && rm -rf /var/lib/apt/lists/*
COPY --from=eclipse-temurin:21-jre /opt/java/openjdk /opt/java
COPY --from=mcr.microsoft.com/dotnet/aspnet:8.0 /usr/share/dotnet /opt/dotnet
ENV PATH="/opt/java/bin:/opt/dotnet:$PATH" DOTNET_ROOT=/opt/dotnet PYTHONUNBUFFERED=1
WORKDIR /app
COPY backend/python backend/python
RUN pip install --no-cache-dir -r backend/python/requirements.txt
COPY backend/ruby backend/ruby
COPY --from=cpp /cpp/build backend/cpp/build
COPY --from=java /java/build backend/java/build
COPY --from=csharp /csharp/out backend/csharp/out
COPY --from=screens /app/dist frontend/dist
COPY deploy deploy
RUN useradd --system --create-home dst
ENV DST_DATA=/var/data PORT=8000
CMD ["bash", "deploy/run.sh"]
