"""Gemini JSON Schema compatibility for MCP tools on ChatterMate's Agno pin.

Agno 1.7.6 assumes ``additionalProperties.type`` is one string. Gemini's
Developer API also rejects ``additionalProperties``. MCP maps are therefore
presented to Gemini as JSON text and decoded back into objects by the generic
MCP entrypoint adapter before the server receives the arguments.
"""

from copy import deepcopy
import json


_PATCHED = "_rekov_mcp_schema_compat"
_MCP_ADAPTER_PATCHED = "_rekov_mcp_map_adapter"


def _decode_map_value(schema, value):
    """Restore JSON-text map arguments and recursively decode nested maps."""
    if not isinstance(schema, dict):
        return value

    alternatives = schema.get("anyOf") or schema.get("oneOf")
    if isinstance(alternatives, list):
        for branch in alternatives:
            try:
                return _decode_map_value(branch, value)
            except (TypeError, ValueError, json.JSONDecodeError):
                continue
        return value

    schema_type = schema.get("type")
    if isinstance(schema_type, list):
        if "object" in schema_type and "additionalProperties" in schema:
            schema_type = "object"
        else:
            schema_type = next((kind for kind in schema_type if kind != "null"), None)

    if schema_type in (None, "object") and "additionalProperties" in schema:
        if isinstance(value, str):
            value = json.loads(value)
        if not isinstance(value, dict):
            return value
        properties = schema.get("properties") or {}
        additional = schema.get("additionalProperties")
        return {
            key: _decode_map_value(properties.get(key, additional), item)
            if isinstance(properties.get(key, additional), dict) else item
            for key, item in value.items()
        }

    if schema_type == "object" and isinstance(value, dict):
        properties = schema.get("properties") or {}
        return {
            key: _decode_map_value(properties[key], item) if key in properties else item
            for key, item in value.items()
        }

    if schema_type == "array" and isinstance(value, list):
        item_schema = schema.get("items")
        return [_decode_map_value(item_schema, item) for item in value]

    return value


def _decode_mcp_arguments(schema, arguments):
    if not isinstance(schema, dict) or not isinstance(arguments, dict):
        return arguments
    properties = schema.get("properties") or {}
    return {
        key: _decode_map_value(properties[key], value) if key in properties else value
        for key, value in arguments.items()
    }


def _patch_mcp_map_adapter():
    try:
        import agno.tools.mcp as agno_mcp
    except ImportError:
        return

    original_get_entrypoint = agno_mcp.get_entrypoint_for_tool
    if getattr(original_get_entrypoint, _MCP_ADAPTER_PATCHED, False):
        return

    def get_entrypoint_for_tool(tool, session):
        entrypoint = original_get_entrypoint(tool, session)
        input_schema = tool.inputSchema

        async def decode_map_arguments(agent, *args, **kwargs):
            decoded = _decode_mcp_arguments(input_schema, kwargs)
            return await entrypoint(agent, *args, **decoded)

        return decode_map_arguments

    setattr(get_entrypoint_for_tool, _MCP_ADAPTER_PATCHED, True)
    agno_mcp.get_entrypoint_for_tool = get_entrypoint_for_tool


def apply_gemini_schema_compatibility() -> bool:
    try:
        from agno.utils import gemini as agno_gemini
        from google.genai.types import Schema, Type
    except ImportError:
        return False

    if getattr(agno_gemini.convert_schema, _PATCHED, False):
        return True

    original_convert_schema = agno_gemini.convert_schema

    def normalise_type_arrays(schema):
        """Translate JSON Schema's type arrays to Agno's supported anyOf form."""
        if isinstance(schema, list):
            return [normalise_type_arrays(item) for item in schema]
        if not isinstance(schema, dict):
            return schema

        result = {
            key: deepcopy(value) if key == "additionalProperties" else normalise_type_arrays(value)
            for key, value in schema.items()
        }
        types = result.get("type")
        if not isinstance(types, list):
            return result

        alternatives = [item for item in types if item != "null"]
        if len(alternatives) == 1:
            result["type"] = alternatives[0]
            if len(alternatives) != len(types):
                result["nullable"] = True
            return result
        if not alternatives:
            result["type"] = "null"
            return result

        branch_base = {key: value for key, value in result.items() if key not in ("type", "nullable", "anyOf")}
        branches = []
        for item in alternatives:
            branches.append({**deepcopy(branch_base), "type": item})
        if len(alternatives) != len(types):
            branches.append({"type": "null"})
        result.pop("type", None)
        result.pop("nullable", None)
        result["anyOf"] = branches
        return result

    def convert_union(types, schema, root_schema):
        nullable = "null" in types or schema.get("nullable") is True
        alternatives = [item for item in types if item != "null"]
        converted = []
        for item in alternatives:
            branch = deepcopy(schema)
            branch["type"] = item
            branch.pop("nullable", None)
            result = convert_schema(branch, root_schema)
            if result is not None:
                converted.append(result)

        if not converted:
            return Schema(nullable=True, description=schema.get("description"), default=schema.get("default"))
        if len(converted) == 1:
            if nullable:
                converted[0].nullable = True
            return converted[0]
        return Schema(
            any_of=converted,
            nullable=nullable,
            description=schema.get("description"),
            default=schema.get("default"),
        )

    def convert_composition(keyword, schema, root_schema):
        branches = [convert_schema(branch, root_schema) for branch in schema.get(keyword, [])]
        branches = [branch for branch in branches if branch is not None]
        if not branches:
            return None
        if len(branches) == 1:
            return branches[0]
        return Schema(
            any_of=branches,
            nullable=schema.get("nullable", False),
            description=schema.get("description"),
            default=schema.get("default"),
        )

    def convert_schema(schema_dict, root_schema=None):
        if not isinstance(schema_dict, dict):
            return original_convert_schema(schema_dict, root_schema)

        root = schema_dict if root_schema is None else root_schema
        schema_type = schema_dict.get("type")
        if isinstance(schema_type, list):
            return convert_union(schema_type, schema_dict, root)

        # Gemini Developer API rejects additionalProperties. Carry open maps as
        # JSON text through the function call, then restore the original JSON
        # object in the MCP entrypoint adapter. Include the source schema in the
        # description so the model retains field/type guidance for known maps.
        if (schema_type in ("object", None)
                and "additionalProperties" in schema_dict
                and schema_dict.get("additionalProperties") is not False):
            additional = schema_dict["additionalProperties"]
            if isinstance(additional, (dict, bool)):
                description = schema_dict.get("description", "")
                description += " Supply this open JSON object as JSON-encoded text; the MCP adapter restores it to an object. Original schema: "
                description += json.dumps(schema_dict, ensure_ascii=False, separators=(",", ":"))[:1800]
                return Schema(type=Type.STRING, description=description.strip())

        # additionalProperties:false is represented by Gemini's ordinary object
        # schema; MCP still validates the original, closed input schema.
        if schema_type == "object" and schema_dict.get("additionalProperties") is False:
            schema_dict = deepcopy(schema_dict)
            schema_dict.pop("additionalProperties", None)

        # Agno handles anyOf already; add oneOf with the same provider-level
        # union representation. The MCP server remains the authority that
        # validates the actual function arguments.
        if schema_type in (None, "") and "oneOf" in schema_dict:
            return convert_composition("oneOf", schema_dict, root)

        schema_copy = normalise_type_arrays(deepcopy(schema_dict))
        converted = original_convert_schema(schema_copy, root)
        if converted is not None and schema_dict.get("nullable") is True:
            converted.nullable = True
        return converted

    setattr(convert_schema, _PATCHED, True)
    agno_gemini.convert_schema = convert_schema
    _patch_mcp_map_adapter()
    return True


apply_gemini_schema_compatibility()
