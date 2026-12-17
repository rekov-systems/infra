#!/usr/bin/env python3
"""Remove ITFlow data from an existing encrypted VPS recovery artifact."""
from __future__ import annotations

import gzip
import hashlib
import copy
import os
import re
import subprocess
import sys
import tarfile
import tempfile
import shutil
from pathlib import Path, PurePosixPath


PASSPHRASE = os.environ.get("RECOVERY_PASSPHRASE")
if not PASSPHRASE:
    raise SystemExit("RECOVERY_PASSPHRASE is required")


def openssl_decrypt(source: Path, target: Path) -> None:
    with target.open("wb") as output:
        subprocess.run(
            ["openssl", "enc", "-d", "-aes-256-cbc", "-pbkdf2", "-salt",
             "-pass", "env:RECOVERY_PASSPHRASE", "-in", str(source)],
            check=True, stdout=output, env=os.environ,
        )


def openssl_encrypt(source: Path, target: Path) -> None:
    with target.open("wb") as output:
        subprocess.run(
            ["openssl", "enc", "-aes-256-cbc", "-pbkdf2", "-salt",
             "-pass", "env:RECOVERY_PASSPHRASE", "-in", str(source)],
            check=True, stdout=output, env=os.environ,
        )


def normalized(name: str) -> str:
    while name.startswith("./"):
        name = name[2:]
    return name.lstrip("/")


def excluded_path(name: str) -> bool:
    parts = PurePosixPath(normalized(name)).parts
    if any("itflow" in part.lower() or "jcflow" in part.lower() or part.lower() == "rekov-ops" for part in parts):
        return True
    if len(parts) >= 3 and parts[:2] == ("opt", "rekov"):
        if parts[2] in {"itflow", "itflow-mcp", "rekov-ops"}:
            return True
    if len(parts) >= 6 and parts[:4] == ("var", "lib", "docker", "volumes"):
        volume = parts[4].lower()
        if volume.startswith("rekov-ops_") or volume.startswith("itflow-mcp_"):
            return True
    if len(parts) >= 4 and parts[:3] == ("var", "lib", "mysql") and ("itflow" in parts[3].lower() or "jcflow" in parts[3].lower()):
        return True
    return False


ITFLOW_CADDY_BLOCK = re.compile(
    r"(?ms)^\s*# Rekov ITFlow\s*\n\s*(?:http://)?management\.rekov\.co\s*\{.*?^\}\s*\n?"
)
UNMARKED_CADDY_BLOCK = re.compile(
    r"(?ms)^\s*(?:http://)?management\.rekov\.co\s*\{.*?^\}\s*\n?"
)


def transform_caddy(data: bytes) -> tuple[bytes, bool]:
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError:
        return data, False
    transformed = ITFLOW_CADDY_BLOCK.sub("", text)
    transformed = UNMARKED_CADDY_BLOCK.sub("", transformed)
    if "management.rekov.co" in transformed:
        raise RuntimeError("ITFlow hostname remains in archived Caddy configuration")
    return transformed.encode("utf-8"), transformed != text


def sanitize_tar(path: Path) -> bool:
    with tempfile.TemporaryDirectory(prefix="itflow-snapshot-") as tmp:
        root = Path(tmp)
        raw = root / "state.tar.gz"
        sanitized = root / "state-sanitized.tar.gz"
        openssl_decrypt(path, raw)
        changed = False
        with tarfile.open(raw, "r:gz") as source, tarfile.open(sanitized, "w:gz", format=tarfile.PAX_FORMAT) as output:
            for member in source:
                if excluded_path(member.name):
                    changed = True
                    continue
                data_stream = source.extractfile(member) if member.isfile() else None
                if data_stream is None:
                    output.addfile(member)
                    continue
                data = data_stream.read()
                member_name = normalized(member.name)
                if member_name.endswith("/Caddyfile") or member_name == "opt/rekov/chattermate/Caddyfile":
                    data, caddy_changed = transform_caddy(data)
                    changed = changed or caddy_changed
                output_info = copy.copy(member)
                output_info.size = len(data)
                import io
                output.addfile(output_info, io.BytesIO(data))
        if not changed:
            return False
        verify = root / "verify.tar.gz"
        openssl_encrypt(sanitized, verify)
        # Verify the new ciphertext and archive before replacing the R2 object.
        check = root / "verify-plain.tar.gz"
        openssl_decrypt(verify, check)
        with tarfile.open(check, "r:gz") as archive:
            remaining = [name for name in archive.getnames() if excluded_path(name)]
            if remaining:
                raise RuntimeError(f"ITFlow paths remain in sanitized archive: {remaining[:5]}")
            for member in archive:
                normalized_name = normalized(member.name)
                if member.isfile() and (normalized_name.endswith("/Caddyfile") or normalized_name == "opt/rekov/chattermate/Caddyfile"):
                    content = archive.extractfile(member).read().decode("utf-8", errors="replace")
                    if "management.rekov.co" in content:
                        raise RuntimeError("ITFlow route remains in sanitized archive")
        staged = path.with_name(path.name + ".sanitized")
        shutil.copyfile(verify, staged)
        os.replace(staged, path)
        return True


DB_MARKER = re.compile(r"^-- Current Database: `([^`]+)`\s*$")
CREATE_DB = re.compile(r"^CREATE DATABASE(?: IF NOT EXISTS)? `([^`]+)`", re.I)
USE_DB = re.compile(r"^USE `([^`]+)`", re.I)


def is_itflow_database(name: str) -> bool:
    return bool(re.search(r"itflow|jcflow", name, re.I))


def sanitize_sql(path: Path) -> bool:
    with tempfile.TemporaryDirectory(prefix="itflow-sql-") as tmp:
        root = Path(tmp)
        raw = root / "dump.sql"
        sanitized = root / "dump-sanitized.sql"
        openssl_decrypt(path, raw)
        changed = False
        current_db: str | None = None
        dropping = False
        with raw.open("r", encoding="utf-8", errors="replace") as source, sanitized.open("w", encoding="utf-8") as output:
            for line in source:
                marker = DB_MARKER.match(line.rstrip("\r\n"))
                if marker:
                    current_db = marker.group(1)
                    dropping = is_itflow_database(current_db)
                    changed = changed or dropping
                    if not dropping:
                        output.write(line)
                    continue
                if current_db is not None and dropping:
                    continue
                statement = CREATE_DB.match(line) or USE_DB.match(line)
                if statement and is_itflow_database(statement.group(1)):
                    changed = True
                    continue
                output.write(line)
        if not changed:
            return False
        verify = root / "verify.sql.enc"
        openssl_encrypt(sanitized, verify)
        check = root / "verify.sql"
        openssl_decrypt(verify, check)
        with check.open("r", encoding="utf-8", errors="replace") as content:
            for line in content:
                marker = DB_MARKER.match(line.rstrip("\r\n"))
                statement = CREATE_DB.match(line) or USE_DB.match(line)
                if (marker and is_itflow_database(marker.group(1))) or (statement and is_itflow_database(statement.group(1))):
                    raise RuntimeError("ITFlow database reference remains in sanitized SQL dump")
        staged = path.with_name(path.name + ".sanitized")
        shutil.copyfile(verify, staged)
        os.replace(staged, path)
        return True


def sanitize_inventory(path: Path) -> bool:
    data = path.read_text(encoding="utf-8", errors="replace")
    kept = [line for line in data.splitlines(keepends=True)
            if not re.search(r"itflow|jcflow|rekov-ops|management\.rekov\.co", line, re.I)]
    transformed = "".join(kept)
    if transformed == data:
        return False
    path.write_text(transformed, encoding="utf-8")
    return True


if len(sys.argv) != 2:
    raise SystemExit("Usage: sanitize-itflow-recovery.py <local-recovery-directory>")
directory = Path(sys.argv[1])
changed_files: list[Path] = []
for path in sorted(directory.iterdir()):
    if not path.is_file():
        continue
    name = path.name.lower()
    changed = False
    if name.endswith("-state.tar.gz.enc"):
        changed = sanitize_tar(path)
    elif name.endswith("-mariadb.sql.enc"):
        changed = sanitize_sql(path)
    elif name.endswith("-inventory.txt"):
        changed = sanitize_inventory(path)
    if changed:
        changed_files.append(path)

if not changed_files:
    print("No ITFlow data found in the listed artifacts.")
    raise SystemExit(0)

for path in changed_files:
    print(f"Sanitized existing artifact: {path.name}")

# Regenerate checksums for this host's files and the snapshot's top-level files.
def digest(path: Path) -> str:
    value = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            value.update(chunk)
    return value.hexdigest()


for host in {p.name.split("-", 1)[0] for p in directory.glob("*-inventory.txt")}:
    files = sorted(p for p in directory.glob(f"{host}-*") if p.name != f"{host}-SHA256SUMS")
    if files:
        manifest = directory / f"{host}-SHA256SUMS"
        manifest.write_text("".join(f"{digest(p)}  {p.name}\n" for p in files), encoding="utf-8")
all_files = sorted(p for p in directory.iterdir() if p.is_file() and p.name != "SHA256SUMS")
if (directory / "SHA256SUMS").exists():
    (directory / "SHA256SUMS").write_text(
        "".join(f"{digest(p)}  {p.name}\n" for p in all_files),
        encoding="utf-8",
    )
