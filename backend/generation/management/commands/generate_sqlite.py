import sqlite3

from django.core.management.base import BaseCommand, CommandError

from config_parser import ConfigError
from generation.deepseek import ProviderError
from generation.sqlite_export import generate_sqlite


class Command(BaseCommand):
    help = "Создать новый файл SQLite по YAML через DeepSeek"

    def add_arguments(self, parser):
        parser.add_argument("yaml")
        parser.add_argument("output")

    def handle(self, *args, **options):
        try:
            with open(options["yaml"], "rb") as source:
                generate_sqlite(source, options["output"])
        except (ConfigError, ProviderError, sqlite3.Error, OverflowError, OSError) as exc:
            raise CommandError(str(exc)) from exc
        return options["output"]
