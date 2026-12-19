FROM python:3.12-slim
WORKDIR /app
RUN useradd --create-home --uid 10001 gateway
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PORT=8080
COPY gateway.py /app/gateway.py
USER gateway
EXPOSE 8080
CMD ["python", "/app/gateway.py"]
