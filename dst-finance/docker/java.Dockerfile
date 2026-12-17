FROM eclipse-temurin:21-jdk AS build
WORKDIR /app
COPY backend/java/Reports.java .
RUN javac -d build Reports.java

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app/build build
USER nobody
CMD ["java", "-cp", "build", "Reports"]
