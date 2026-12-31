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
            if key == "constraints" and isinstance(value_node, yaml.MappingNode):
                kind = next((v.value for k, v in node.value if k.value == "type"), None)
                if kind in ("string", "date", "datetime"):
                    _restore_text_values(value_node)
            result[key] = self.construct_object(value_node, deep=deep)
        return result


def _restore_text_values(constraints):
    # Older editors emitted plain no/yes and dates. PyYAML tags them as YAML 1.1
    # booleans or timestamps. Only restore their spelling in textual enums.
    for rule, values in constraints.value:
        if rule.value != "allowed_values" or not isinstance(values, yaml.SequenceNode):
            continue
        for item in values.value:
            if not isinstance(item, yaml.ScalarNode):
                continue
            legacy_bool = item.tag == "tag:yaml.org,2002:bool" and item.value.lower() in ("yes", "no", "on", "off")
            if legacy_bool or item.tag == "tag:yaml.org,2002:timestamp":
                item.tag = "tag:yaml.org,2002:str"


def _decimal(loader, node):
    # Сохраняем точность исходной записи для диапазонов и decimal_places.
    number = Decimal(loader.construct_scalar(node).replace("_", ""))
    if not number.is_finite() or abs(number.as_tuple().exponent) > 4096:
        raise ConfigError("Недопустимый десятичный показатель")
    return number


_Loader.add_constructor("tag:yaml.org,2002:float", _decimal)


def load_document(source):
    """Принять YAML (str, bytes или открытый поток) и вернуть словарь без добавления флагов."""
    try:
        config = yaml.load(source, Loader=_Loader)
    except yaml.MarkedYAMLError as exc:
        mark = exc.problem_mark
        raise ConfigError(f"Строка {mark.line + 1}, столбец {mark.column + 1}: {exc.problem}") from exc
    except ConfigError:
        raise
    except (yaml.YAMLError, InvalidOperation, ValueError, KeyError, AttributeError, OverflowError, RecursionError) as exc:
        raise ConfigError(f"Некорректный YAML: {exc}") from exc
    return config


def parse_config(source):
    return validate_config(load_document(source))
