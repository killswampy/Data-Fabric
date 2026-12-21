"""Безопасная загрузка YAML с проверкой дубликатов и точными числами."""
from decimal import Decimal, InvalidOperation

import yaml

from .validator import ConfigError, validate_config


class _Loader(yaml.SafeLoader):
    def compose_node(self, parent, index):
        if self.check_event(yaml.AliasEvent):
            raise ConfigError("Ссылки на YAML-якоря не поддерживаются")
        return super().compose_node(parent, index)

    def construct_mapping(self, node, deep=False):
        if not isinstance(node, yaml.MappingNode):
            return super().construct_mapping(node, deep=deep)
        result = {}
        for key_node, value_node in node.value:
            key = self.construct_object(key_node)
            if not isinstance(key, str) or not key.strip() or key in result:
                mark = key_node.start_mark
                reason = "повтор ключа" if isinstance(key, str) and key in result else "нужно строковое имя"
                raise ConfigError(f"Строка {mark.line + 1}, столбец {mark.column + 1}: {reason} ({key!r})")
            result[key] = self.construct_object(value_node, deep=deep)
        return result


def _decimal(loader, node):
    # Сохраняем точность исходной записи для диапазонов и decimal_places.
    number = Decimal(loader.construct_scalar(node).replace("_", ""))
    if not number.is_finite() or abs(number.as_tuple().exponent) > 4096:
        raise ConfigError("Недопустимый десятичный показатель")
    return number


_Loader.add_constructor("tag:yaml.org,2002:float", _decimal)


def parse_config(source):
    """Принять YAML (str, bytes или открытый поток) и вернуть словарь с флагами по умолчанию."""
    try:
        config = yaml.load(source, Loader=_Loader)
    except yaml.MarkedYAMLError as exc:
        mark = exc.problem_mark
        raise ConfigError(f"Строка {mark.line + 1}, столбец {mark.column + 1}: {exc.problem}") from exc
    except ConfigError:
        raise
    except (yaml.YAMLError, InvalidOperation, ValueError, KeyError, AttributeError, OverflowError, RecursionError) as exc:
        raise ConfigError(f"Некорректный YAML: {exc}") from exc
    return validate_config(config)
