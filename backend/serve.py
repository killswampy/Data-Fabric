"""Local single-process site. Both the UI and the Django API use the same origin."""
from waitress import serve
from config.wsgi import application


if __name__ == "__main__":
    serve(application, host="127.0.0.1", port=8000, threads=16,
          max_request_body_size=1024 * 1024, channel_timeout=3600, expose_tracebacks=False)
