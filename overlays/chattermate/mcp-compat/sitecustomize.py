"""Gemini JSON Schema compatibility for MCP tools on ChatterMate's Agno pin.

Agno 1.7.6 assumes ``additionalProperties.type`` is one string. MCP servers
commonly publish JSON Schema unions there (for example, ``[string, number,
boolean]``), which makes Gemini schema conversion raise before any prompt is
sent. Patch only Agno's Gemini converter; MCP tool definitions and execution
arguments remain unchanged.
"""

from copy import deepcopy


_PATCHED = "_rekov_mcp_schema_compat"


def apply_gemini_schema_compatibility() -> bool:
    try:
        from agno.utils import gemini as agno_gemini
        from google.genai.types import Schema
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

        # Agno 1.7.6 also ignores unions placed in additionalProperties. Give
        # Gemini the same generic map placeholder Agno already uses, but keep
        # the complete value union on that placeholder instead of choosing one
        # branch or throwing on list.upper().
        additional = schema_dict.get("additionalProperties")
        if schema_type == "object" and isinstance(additional, dict):
            additional_types = additional.get("type")
            composition = "anyOf" if "anyOf" in additional else "oneOf" if "oneOf" in additional else None
            if isinstance(additional_types, list) or composition:
                safe_schema = deepcopy(schema_dict)
                safe_additional = safe_schema["additionalProperties"]
                if isinstance(additional_types, list):
                    first = next((item for item in additional_types if item != "null"), None)
                    safe_additional["type"] = first or "string"
                else:
                    first_branch = (safe_additional.get(composition) or [{}])[0]
                    safe_additional["type"] = first_branch.get("type", "string")

                safe_schema = normalise_type_arrays(safe_schema)
                converted = original_convert_schema(safe_schema, root)
                if converted is not None and converted.properties is not None:
                    if isinstance(additional_types, list):
                        value_schema = convert_union(additional_types, additional, root)
                    else:
                        value_schema = convert_composition(composition, additional, root)
                    if value_schema is not None:
                        converted.properties["example_key"] = value_schema
                return converted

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
    return True


apply_gemini_schema_compatibility()
