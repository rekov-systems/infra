from agno.utils import gemini
from google.genai.types import Type
from sitecustomize import _decode_mcp_arguments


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

    assert query.type == Type.STRING
    assert "JSON-encoded text" in query.description
    assert "string" in query.description and "number" in query.description and "boolean" in query.description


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
    assert parameters.properties["query"].type == Type.STRING
    assert parameters.properties["body"].type == Type.STRING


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
    labels = parameters.properties["filters"].properties["labels"]
    assert labels.type == Type.STRING


def test_mcp_adapter_decodes_json_text_maps_before_calling_server():
    schema = {
        "type": "object",
        "properties": {
            "path": {"type": "string"},
            "query": {
                "type": "object",
                "additionalProperties": {"type": ["string", "number", "boolean"]},
            },
            "body": {"type": "object", "additionalProperties": True},
        },
    }

    decoded = _decode_mcp_arguments(schema, {
        "path": "/tasks",
        "query": '{"page":2,"active":true}',
        "body": '{"title":"MCP regression","description":"Temporary"}',
    })

    assert decoded == {
        "path": "/tasks",
        "query": {"page": 2, "active": True},
        "body": {"title": "MCP regression", "description": "Temporary"},
    }


def test_nested_open_object_maps_preserve_their_json_schema_shape():
    schema = {
        "type": "object",
        "properties": {
            "body": {
                "type": "object",
                "additionalProperties": {
                    "type": "object",
                    "additionalProperties": {"oneOf": [{"type": "string"}, {"type": "integer"}]},
                },
            }
        },
    }

    parameters = _format("nested_write", schema)
    assert parameters.properties["body"].type == Type.STRING

    original = {
        "type": "object",
        "properties": {
            "body": {
                "type": "object",
                "additionalProperties": {
                    "type": "object",
                    "additionalProperties": {"oneOf": [{"type": "string"}, {"type": "integer"}]},
                },
            }
        },
    }
    decoded = _decode_mcp_arguments(original, {"body": '{"first":{"value":"text"},"second":{"value":3}}'})
    assert decoded == {"body": {"first": {"value": "text"}, "second": {"value": 3}}}
