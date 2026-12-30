"""DeepSeek Chat Completions transport. Credentials are read only at request time."""
from dataclasses import dataclass
import math
import os
from pathlib import Path

import requests

from .exceptions import ProviderError
from .budget import account_for


@dataclass(frozen=True)
class Settings:
    batch_size: int = 25
    max_attempts: int = 3
    timeout_seconds: float = 120
    max_tokens: int = 8192
    base_url: str = "https://api.deepseek.com"
    model: str = "deepseek-flash"
    json_mode: bool = True

    def __post_init__(self):
        for name in ("batch_size", "max_attempts", "max_tokens"):
            value = getattr(self, name)
            if type(value) is not int or value < 1:
                raise ValueError(f"{name} must be a positive integer")
        if not math.isfinite(self.timeout_seconds) or self.timeout_seconds <= 0:
            raise ValueError("timeout_seconds must be finite and positive")


KEY_FILE = Path(__file__).resolve().parents[1] / ".deepseek-key"


def _api_key():
    key = os.environ.get("DEEPSEEK_API_KEY")
    if key is None:
        try:
            key = KEY_FILE.read_text(encoding="utf-8")
        except FileNotFoundError:
            key = ""
        except (OSError, UnicodeError) as exc:
            raise ProviderError("Не удалось прочитать .deepseek-key") from exc
    if not key.strip():
        raise ProviderError("Не задан DEEPSEEK_API_KEY")
    return key.strip()


def complete(messages, settings):
    key = _api_key()
    with account_for(messages, settings) as (maximum, receipt):
        return _send(messages, settings, key, maximum, receipt)


def _send(messages, settings, key, maximum, receipt):
    body = {"model": settings.model, "messages": messages, "max_tokens": maximum}
    if settings.json_mode:
        body["response_format"] = {"type": "json_object"}
    try:
        response = requests.post(
            settings.base_url.rstrip("/") + "/chat/completions", json=body,
            headers={"Authorization": f"Bearer {key}"}, timeout=settings.timeout_seconds,
            allow_redirects=False,
        )
    except requests.RequestException as exc:
        raise ProviderError(f"DeepSeek: {type(exc).__name__}", retryable=True) from exc
    status = response.status_code
    if status != 200:
        raise ProviderError(f"DeepSeek HTTP {status}", status in (408, 429) or status >= 500)
    try:
        payload = response.json()
        usage = payload.get("usage") or {}
        total = usage.get("total_tokens")
        if type(total) is not int or total < 1:
            total = (usage.get("prompt_tokens") or 0) + (usage.get("completion_tokens") or 0)
        if type(total) is int and total > 0:
            receipt["tokens"] = total
        choice = payload["choices"][0]
        if "tokens" not in receipt:
            # Fallback for compatible providers without usage metadata.
            text = (choice.get("message") or {}).get("content") or ""
            receipt["tokens"] = sum(len(m["content"].encode()) for m in messages) + len(text.encode())
        if choice.get("finish_reason") == "length":
            raise ValueError("Ответ обрезан: уменьшите batch_size или увеличьте max_tokens")
        content = choice["message"]["content"]
        if not isinstance(content, str) or not content.strip():
            raise ValueError("DeepSeek вернул пустой ответ")
        return content
    except (KeyError, IndexError, TypeError, AttributeError, requests.exceptions.JSONDecodeError) as exc:
        raise ProviderError("DeepSeek: некорректная структура ответа", retryable=True) from exc
