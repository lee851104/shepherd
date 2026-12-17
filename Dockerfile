# Live version of the dashboard (used by the Hugging Face Space; also runs anywhere Docker does)
FROM python:3.12-slim

# Hugging Face runs containers as user 1000
RUN useradd -m -u 1000 user
WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY --chown=user . .
# the app writes its data cache to /app/cache, so the folder must belong to the runtime user
RUN mkdir -p /app/cache && chown user:user /app /app/cache
USER user

ENV HOST=0.0.0.0 PORT=7860 PYTHONUNBUFFERED=1
EXPOSE 7860
CMD ["python", "server.py"]
