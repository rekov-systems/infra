from agno.utils import gemini
from google.genai.types import Type


def _format(name, schema):
    return gemini.format_function_definitions(
        [{"type": "function", "function": {"name": name, "parameters": schema}}]
    ).function_declarations[0].parameters


def test_live_freeitsm_api_get_query_union_converts_without_losing_types():
    schema = {
        "type": "object",
        "properties": {
            "path": {"type": "string"},
            "query": {
                "type": "object",
                "additionalProperties": {"type": ["string", "number", "boolean"]},
            },
        },
        "required": ["path"],
    }

    parameters = _format("freeitsm_api_get", schema)
    query = parameters.properties["query"]
    value = query.properties["example_key"]

    assert query.type == Type.OBJECT
    assert {branch.type for branch in value.any_of} == {Type.STRING, Type.NUMBER, Type.BOOLEAN}


def test_live_freeitsm_api_write_query_union_converts():
    schema = {
        "type": "object",
        "properties": {
            "method": {"type": "string"},
            "path": {"type": "string"},
            "body": {"type": "object", "additionalProperties": True},
            "query": {
                "type": "object",
                "additionalProperties": {"type": ["string", "number", "boolean"]},
            },
        },
    }

    parameters = _format("freeitsm_api_write", schema)
    value = parameters.properties["query"].properties["example_key"]

    assert {branch.type for branch in value.any_of} == {Type.STRING, Type.NUMBER, Type.BOOLEAN}
    assert parameters.properties["body"].type == Type.OBJECT


def test_nullable_union_is_preserved_without_mutating_mcp_schema():
    schema = {
        "type": "object",
        "properties": {"priority": {"type": ["null", "string"]}},
    }
    original = {"type": "object", "properties": {"priority": {"type": ["null", "string"]}}}

    parameters = _format("update_ticket", schema)

    assert parameters.properties["priority"].type == Type.STRING
    assert parameters.properties["priority"].nullable is True
    assert schema == original


def test_existing_anyof_and_oneof_compositions_keep_all_branches():
    schema = {
        "type": "object",
        "properties": {
            "any": {"anyOf": [{"type": "string"}, {"type": "integer"}]},
            "one": {"oneOf": [{"type": "boolean"}, {"type": "number"}]},
        },
    }

    parameters = _format("composed", schema)

    assert {branch.type for branch in parameters.properties["any"].any_of} == {Type.STRING, Type.INTEGER}
    assert {branch.type for branch in parameters.properties["one"].any_of} == {Type.BOOLEAN, Type.NUMBER}


def test_union_inside_nested_additional_properties_is_supported():
    schema = {
        "type": "object",
        "properties": {
            "filters": {
                "type": "object",
                "properties": {
                    "labels": {
                        "type": "object",
                        "additionalProperties": {"type": ["string", "null"]},
                    }
                },
            }
        },
    }

    parameters = _format("nested", schema)
    value = parameters.properties["filters"].properties["labels"].properties["example_key"]

    assert value.type == Type.STRING
    assert value.nullable is True
