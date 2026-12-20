#!/usr/bin/env python3
"""Credentia Local Engine bridge for Datalux/Osintgram (v2.x, Base mode only).

This wrapper imports the unmodified GPL-3.0 upstream service layer directly
from ``--repo-dir`` and stores all local state (credentials.ini, SQLite cache,
saved dossiers, instagrapi session) strictly inside ``--data-dir``.

Security invariants:
- Reads request payloads from stdin (never argv) so secrets stay out of `ps`.
- Never installs or requires Ollama / LLM dependencies (Base mode only).
- Enforces public-profile-only execution via upstream OsintgramService.
- Masks tokens in every status/error response.
- Neutralizes CSV formula injection and escapes all HTML report output.
- Supports cooperative mid-run cancellation via a cancel flag file wired to
  ``service.api.cancelled`` (threading.Event).

Attribution:
- Upstream project: https://github.com/Datalux/Osintgram (GPL-3.0)
- Copyright (c) Giuseppe Criscione (Datalux) and contributors.
"""

from __future__ import annotations

import argparse
import ast
import configparser
import csv
import html
import io
import json
import os
import re
import sys
import threading
import time
import typing
from pathlib import Path
from typing import Any, Optional

DEFAULT_CACHE_TTL_SECONDS = 6 * 3600
TARGET_FREE_COMMANDS = {"search_hashtag", "search_location", "get_post_comments"}

COMMAND_GROUPS = {
    "get_user_info": "Profile",
    "get_account_about": "Profile",
    "get_user_propic": "Profile",
    "get_suggested_profiles": "Profile",
    "get_followers": "Network & Connections",
    "get_followings": "Network & Connections",
    "compare_with": "Network & Connections",
    "get_people_who_commented": "Network & Connections",
    "get_people_who_tagged": "Network & Connections",
    "get_people_tagged_by_user": "Network & Connections",
    "get_hashtags": "Content & Activity",
    "get_addrs": "Content & Activity",
    "get_captions": "Content & Activity",
    "get_total_comments": "Content & Activity",
    "get_total_likes": "Content & Activity",
    "get_media_type": "Content & Activity",
    "get_posting_times": "Content & Activity",
    "get_photo_descriptions": "Content & Activity",
    "get_comment_data": "Content & Activity",
    "get_user_photos": "Media & Stories",
    "get_user_stories": "Media & Stories",
    "get_highlights": "Media & Stories",
    "search_hashtag": "Discovery (No Target)",
    "search_location": "Discovery (No Target)",
    "get_post_comments": "Discovery (No Target)",
    "get_followers_email": "Public Contacts",
    "get_followings_email": "Public Contacts",
    "get_followers_phone": "Public Contacts",
    "get_followings_phone": "Public Contacts",
}

HIKER_ONLY_COMMANDS = {"get_suggested_profiles", "get_account_about"}


def _emit(payload: dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(payload, ensure_ascii=False, default=str) + "\n")
    sys.stdout.flush()


def _redact_text(text: str, secrets_to_hide: list[str]) -> str:
    out = str(text or "")
    for secret in secrets_to_hide:
        if secret and len(secret) >= 6:
            out = out.replace(secret, "[REDACTED]")
    out = re.sub(r"(?i)(bearer\s+)[A-Za-z0-9._\-+/=]{12,}", r"\1[REDACTED]", out)
    out = re.sub(r"(?i)(hikerapi_token\s*[=:]\s*)[^\s,;]+", r"\1[REDACTED]", out)
    out = re.sub(r"(?i)(password\s*[=:]\s*)[^\s,;]+", r"\1[REDACTED]", out)
    return out


def _mask_token(token: Optional[str]) -> Optional[str]:
    token = (token or "").strip()
    if not token:
        return None
    if len(token) > 12:
        return f"{token[:4]}…{token[-4:]}"
    return "…" * min(len(token), 12)


def _setup_paths(repo_dir: Path, data_dir: Path) -> None:
    repo_str = str(repo_dir.resolve())
    if repo_str not in sys.path:
        sys.path.insert(0, repo_str)
    data_dir.mkdir(parents=True, exist_ok=True)
    (data_dir / "config").mkdir(parents=True, exist_ok=True)
    (data_dir / "cache").mkdir(parents=True, exist_ok=True)
    (data_dir / "dossier").mkdir(parents=True, exist_ok=True)
    # Upstream OsintgramService/dossier/instagrapi resolve config/ and dossier/ relative to cwd.
    os.chdir(str(data_dir.resolve()))


def _credentials_path(data_dir: Path) -> Path:
    return data_dir / "config" / "credentials.ini"


def _session_path(data_dir: Path) -> Path:
    return data_dir / "config" / "instagrapi_session.json"


def _cache_path(data_dir: Path) -> Path:
    return data_dir / "cache" / "request_cache.sqlite"


def _read_ini(data_dir: Path) -> configparser.ConfigParser:
    parser = configparser.ConfigParser(interpolation=None)
    cred_file = _credentials_path(data_dir)
    if cred_file.exists():
        parser.read(cred_file, encoding="utf-8")
    return parser


def _write_ini(data_dir: Path, parser: configparser.ConfigParser) -> None:
    cred_file = _credentials_path(data_dir)
    cred_file.parent.mkdir(parents=True, exist_ok=True)
    with open(cred_file, "w", encoding="utf-8") as handle:
        parser.write(handle)
    try:
        os.chmod(cred_file, 0o600)
    except OSError:
        pass


def _resolve_hiker_token(data_dir: Path) -> tuple[Optional[str], Optional[str]]:
    env_tok = (os.getenv("HIKERAPI_TOKEN") or "").strip()
    if env_tok:
        return env_tok, "env"
    parser = _read_ini(data_dir)
    file_tok = (parser.get("Credentials", "hikerapi_token", fallback="") or "").strip()
    if file_tok:
        return file_tok, "file"
    return None, None


def _parse_google_doc(doc: str) -> tuple[str, dict[str, str]]:
    summary, _, args_block = (doc or "").partition("Args:")
    param_docs: dict[str, str] = {}
    current: Optional[str] = None
    for line in args_block.splitlines():
        name, sep, text = line.strip().partition(":")
        if sep and name.isidentifier():
            current = name
            param_docs[current] = text.strip()
        elif current and line.strip():
            param_docs[current] += " " + line.strip()
    return " ".join(summary.split()), param_docs


def _annotate_spec(spec: dict[str, Any]) -> dict[str, Any]:
    name = spec["name"]
    spec["group"] = COMMAND_GROUPS.get(name, "Other")
    spec["hikerOnly"] = name in HIKER_ONLY_COMMANDS
    spec["needsTarget"] = bool(spec.get("needs_target", name not in TARGET_FREE_COMMANDS))
    return spec


def _specs_from_ast(repo_dir: Path) -> list[dict[str, Any]]:
    """Introspect real command signatures & docstrings from upstream src/web/tools.py
    without requiring optional runtime packages (hikerapi/geopy) to be imported yet."""
    tools_py = repo_dir / "src" / "web" / "tools.py"
    tree = ast.parse(tools_py.read_text(encoding="utf-8"), filename=str(tools_py))
    build_fn: Optional[ast.FunctionDef] = None
    for node in tree.body:
        if isinstance(node, ast.FunctionDef) and node.name == "build_tools":
            build_fn = node
            break
    if build_fn is None:
        return []

    int_params = {"limit", "limit_posts", "match_limit", "max_checks"}
    defs: dict[str, ast.FunctionDef] = {}
    returned_names: list[str] = []
    for stmt in build_fn.body:
        if isinstance(stmt, ast.FunctionDef) and not stmt.name.startswith("_"):
            defs[stmt.name] = stmt
        elif isinstance(stmt, ast.Return) and isinstance(stmt.value, ast.List):
            for elt in stmt.value.elts:
                if isinstance(elt, ast.Name):
                    returned_names.append(elt.id)

    specs: list[dict[str, Any]] = []
    for fn_name in returned_names:
        fn = defs.get(fn_name)
        if fn is None:
            continue
        description, param_docs = _parse_google_doc(ast.get_docstring(fn) or "")
        args = fn.args.args
        defaults = fn.args.defaults
        pad = len(args) - len(defaults)
        params = []
        for idx, arg in enumerate(args):
            d_idx = idx - pad
            default_val: Any = None
            if d_idx >= 0:
                d_node = defaults[d_idx]
                if isinstance(d_node, ast.Constant):
                    default_val = d_node.value
                elif isinstance(d_node, ast.Name) and d_node.id == "DEFAULT_CONTACT_MAX_CHECKS":
                    default_val = 100
            choices = None
            if arg.annotation is not None:
                ann = arg.annotation
                if isinstance(ann, ast.Subscript) and isinstance(ann.value, ast.Name) and ann.value.id == "Literal":
                    if isinstance(ann.slice, ast.Tuple):
                        choices = [c.value for c in ann.slice.elts if isinstance(c, ast.Constant)]
            param_spec: dict[str, Any] = {
                "name": arg.arg,
                "type": "integer" if arg.arg in int_params else "string",
                "default": default_val,
                "description": param_docs.get(arg.arg, ""),
            }
            if choices:
                param_spec["choices"] = choices
            params.append(param_spec)
        specs.append(
            _annotate_spec(
                {
                    "name": fn_name,
                    "description": description,
                    "params": params,
                    "needs_target": fn_name not in TARGET_FREE_COMMANDS,
                }
            )
        )
    return specs


def _load_command_specs(repo_dir: Path) -> dict[str, Any]:
    try:
        from src.web.tools import tool_specs  # type: ignore

        specs = [_annotate_spec(s) for s in tool_specs()]
        return {"ok": True, "source": "upstream-runtime", "count": len(specs), "commands": specs}
    except Exception:
        specs = _specs_from_ast(repo_dir)
        if not specs:
            return {"ok": False, "error": "Unable to read Osintgram commands from upstream src/web/tools.py."}
        return {"ok": True, "source": "upstream-ast", "count": len(specs), "commands": specs}


def _csv_safe(val: Any) -> str:
    if val is None:
        return ""
    text = json.dumps(val, ensure_ascii=False, default=str) if isinstance(val, (dict, list)) else str(val)
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + text
    return text


def _build_csv(run_data: dict[str, Any]) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["target", "command", "row_index", "key", "value"])
    target = str(run_data.get("target") or "")
    for entry in run_data.get("results") or []:
        cmd = str(entry.get("name") or "")
        if entry.get("error"):
            writer.writerow([_csv_safe(target), _csv_safe(cmd), 0, "error", _csv_safe(entry.get("error"))])
            continue
        res = entry.get("result")
        if isinstance(res, list):
            for idx, item in enumerate(res):
                if isinstance(item, dict):
                    for k, v in item.items():
                        writer.writerow([_csv_safe(target), _csv_safe(cmd), idx, _csv_safe(k), _csv_safe(v)])
                else:
                    writer.writerow([_csv_safe(target), _csv_safe(cmd), idx, "item", _csv_safe(item)])
        elif isinstance(res, dict):
            for k, v in res.items():
                writer.writerow([_csv_safe(target), _csv_safe(cmd), 0, _csv_safe(k), _csv_safe(v)])
        else:
            writer.writerow([_csv_safe(target), _csv_safe(cmd), 0, "result", _csv_safe(res)])
    return buf.getvalue()


def _build_html(run_data: dict[str, Any]) -> str:
    esc = lambda s: html.escape(str(s if s is not None else ""), quote=True)
    target = run_data.get("target") or "(target-free query)"
    backend = run_data.get("backend") or "unknown"
    saved_at = run_data.get("saved_at")
    ts_label = time.strftime("%Y-%m-%d %H:%M:%S UTC", time.gmtime(saved_at)) if saved_at else time.strftime("%Y-%m-%d %H:%M:%S UTC", time.gmtime())
    api_calls = run_data.get("api_calls_total", 0)
    cache_hits = run_data.get("cache_hits_total", 0)

    sections = []
    for entry in run_data.get("results") or []:
        name = esc(entry.get("name") or "")
        if entry.get("error"):
            body = f'<p class="err">Error: {esc(entry.get("error"))}</p>'
        else:
            pretty = json.dumps(entry.get("result"), ensure_ascii=False, indent=2, default=str)
            body = f"<pre>{esc(pretty)}</pre>"
        sections.append(
            f'<section class="card"><h2>{name}</h2>'
            f'<div class="meta">API calls: {esc(entry.get("api_calls", 0))} · Cache hits: {esc(entry.get("cache_hits", 0))}</div>'
            f"{body}</section>"
        )

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Osintgram Report — {esc(target)}</title>
<style>
  body {{ font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; background: #0f1115; color: #eceef2; margin: 0; padding: 32px; line-height: 1.5; }}
  main {{ max-width: 960px; margin: 0 auto; }}
  header {{ border-bottom: 1px solid #2b2f3a; padding-bottom: 16px; margin-bottom: 24px; }}
  h1 {{ margin: 0 0 8px 0; font-size: 24px; }}
  h2 {{ margin: 0 0 6px 0; font-size: 16px; font-family: ui-monospace, monospace; }}
  .meta {{ color: #9aa3b2; font-size: 12px; margin-bottom: 12px; font-family: ui-monospace, monospace; }}
  .badge {{ display: inline-block; padding: 2px 8px; border-radius: 4px; background: #1e232e; border: 1px solid #323846; font-size: 11px; margin-right: 6px; }}
  .card {{ background: #161922; border: 1px solid #2b2f3a; border-radius: 8px; padding: 16px; margin-bottom: 16px; }}
  pre {{ background: #0b0d12; border: 1px solid #222630; border-radius: 6px; padding: 12px; overflow-x: auto; font-size: 12px; white-space: pre-wrap; word-break: break-word; }}
  .err {{ color: #ff6b6b; font-family: ui-monospace, monospace; font-size: 13px; }}
  footer {{ margin-top: 32px; color: #8c95a6; font-size: 12px; border-top: 1px solid #2b2f3a; padding-top: 16px; }}
</style>
</head>
<body>
<main>
  <header>
    <h1>Osintgram Public Research Report</h1>
    <div class="meta">
      <span class="badge">Target: {esc(target)}</span>
      <span class="badge">Backend: {esc(backend)}</span>
      <span class="badge">Generated: {esc(ts_label)}</span>
      <span class="badge">API Calls: {esc(api_calls)}</span>
      <span class="badge">Cache Hits: {esc(cache_hits)}</span>
    </div>
    <p class="meta">Authorized public-information research only. No private-profile access or authentication bypass.</p>
  </header>
  {''.join(sections) if sections else '<p class="meta">No command results present.</p>'}
  <footer>
    Generated locally by Credentia Local Engine wrapping Datalux/Osintgram (Base mode, no Ollama/AI).
    Licensed under GPL-3.0 (© Giuseppe Criscione / Datalux).
  </footer>
</main>
</body>
</html>
"""


def _action_token_status(data_dir: Path) -> dict[str, Any]:
    token, source = _resolve_hiker_token(data_dir)
    parser = _read_ini(data_dir)
    ig_user = (os.getenv("INSTAGRAM_USERNAME") or parser.get("Credentials", "username", fallback="") or "").strip()
    ig_session = _session_path(data_dir).exists()
    cred_file = _credentials_path(data_dir)
    return {
        "ok": True,
        "hikerapi": {
            "configured": bool(token),
            "source": source,
            "maskedToken": _mask_token(token),
        },
        "instagrapi": {
            "sessionExists": ig_session,
            "usernameConfigured": bool(ig_user),
            "maskedUsername": _mask_token(ig_user) if ig_user else None,
            "sessionPath": str(_session_path(data_dir)),
        },
        "credentialsFile": str(cred_file),
        "defaultBackend": "hikerapi" if token else ("instagrapi" if ig_session else None),
    }


def _action_token_save(data_dir: Path, payload: dict[str, Any]) -> dict[str, Any]:
    token = str(payload.get("token") or "").strip()
    if not token or len(token) < 8:
        return {"ok": False, "error": "Enter a valid HikerAPI token (minimum 8 characters)."}
    if any(ch.isspace() for ch in token):
        return {"ok": False, "error": "Token must not contain whitespace."}
    verify = bool(payload.get("verify", True))
    balance = None
    if verify:
        from src.osint_service import HikerAPIError, check_hiker_token  # type: ignore

        try:
            balance = check_hiker_token(token)
        except HikerAPIError as exc:
            return {"ok": False, "error": _redact_text(f"Token rejected by HikerAPI: {exc}", [token])}
        except Exception as exc:
            return {"ok": False, "error": _redact_text(f"Unable to verify token: {exc}", [token])}

    parser = _read_ini(data_dir)
    if not parser.has_section("Credentials"):
        parser.add_section("Credentials")
    parser.set("Credentials", "hikerapi_token", token)
    _write_ini(data_dir, parser)
    return {
        "ok": True,
        "maskedToken": _mask_token(token),
        "balance": balance,
        "credentialsFile": str(_credentials_path(data_dir)),
    }


def _action_token_verify(data_dir: Path, payload: dict[str, Any]) -> dict[str, Any]:
    override = str(payload.get("token") or "").strip()
    token, source = (override, "input") if override else _resolve_hiker_token(data_dir)
    if not token:
        return {"ok": False, "error": "No HikerAPI token configured locally."}
    from src.osint_service import HikerAPIError, check_hiker_token  # type: ignore

    try:
        balance = check_hiker_token(token)
        return {"ok": True, "source": source, "maskedToken": _mask_token(token), "balance": balance}
    except HikerAPIError as exc:
        return {"ok": False, "error": _redact_text(str(exc), [token])}
    except Exception as exc:
        return {"ok": False, "error": _redact_text(f"Balance check failed: {exc}", [token])}


def _action_token_delete(data_dir: Path) -> dict[str, Any]:
    parser = _read_ini(data_dir)
    if parser.has_section("Credentials") and parser.has_option("Credentials", "hikerapi_token"):
        parser.remove_option("Credentials", "hikerapi_token")
        _write_ini(data_dir, parser)
    return {"ok": True, "removed": True}


def _action_estimate(payload: dict[str, Any]) -> dict[str, Any]:
    from src.web.cost import estimate  # type: ignore

    calls = payload.get("calls") or []
    profile = payload.get("profile") or {}
    max_items = payload.get("maxItems")
    if max_items is not None:
        try:
            max_items = max(1, int(max_items))
        except (TypeError, ValueError):
            max_items = None
    if not isinstance(calls, list) or not calls:
        return {"ok": False, "error": "Select at least one command to estimate."}
    normalized = []
    for c in calls:
        if isinstance(c, dict) and isinstance(c.get("name"), str):
            normalized.append({"name": c["name"], "args": c.get("args") or {}})
    result = estimate(normalized, profile if isinstance(profile, dict) else {}, max_items=max_items)
    result["ok"] = True
    result["note"] = "Estimates are approximate ranges; cached SQLite hits cost zero HikerAPI requests."
    return result


def _configure_dossier(data_dir: Path):
    from src.web import dossier  # type: ignore

    dossier.DOSSIER_DIR = data_dir / "dossier"
    dossier.DOSSIER_DIR.mkdir(parents=True, exist_ok=True)
    return dossier


def _action_cache_stats(data_dir: Path) -> dict[str, Any]:
    from src.web.request_cache import PersistentRequestCache  # type: ignore

    db_path = _cache_path(data_dir)
    cache = PersistentRequestCache(db_path)
    entries = len(cache)
    size_bytes = db_path.stat().st_size if db_path.exists() else 0
    return {"ok": True, "entries": entries, "sizeBytes": size_bytes, "path": str(db_path)}


def _action_cache_clear(data_dir: Path) -> dict[str, Any]:
    from src.web.request_cache import PersistentRequestCache  # type: ignore

    db_path = _cache_path(data_dir)
    cache = PersistentRequestCache(db_path)
    deleted = cache.clear()
    return {"ok": True, "deleted": deleted}


def _action_dossier_list(data_dir: Path, payload: dict[str, Any]) -> dict[str, Any]:
    dossier = _configure_dossier(data_dir)
    target = payload.get("target") or None
    return {"ok": True, "dossiers": dossier.list_for(target)}


def _action_dossier_get(data_dir: Path, payload: dict[str, Any]) -> dict[str, Any]:
    dossier = _configure_dossier(data_dir)
    target = str(payload.get("target") or "").strip()
    dossier_id = str(payload.get("id") or "").strip()
    if not target or not dossier_id:
        return {"ok": False, "error": "Both target and dossier id are required."}
    data = dossier.load(target, dossier_id)
    if data is None:
        return {"ok": False, "error": "Dossier not found."}
    return {"ok": True, "dossier": data}


def _action_dossier_delete(data_dir: Path, payload: dict[str, Any]) -> dict[str, Any]:
    dossier = _configure_dossier(data_dir)
    target = str(payload.get("target") or "").strip()
    dossier_id = str(payload.get("id") or "").strip()
    if not target or not dossier_id:
        return {"ok": False, "error": "Both target and dossier id are required."}
    removed = dossier.delete(target, dossier_id)
    return {"ok": removed, "removed": removed}


def _action_dossier_diff(data_dir: Path, payload: dict[str, Any]) -> dict[str, Any]:
    dossier = _configure_dossier(data_dir)
    target = str(payload.get("target") or "").strip()
    before_id = str(payload.get("beforeId") or "").strip()
    after_id = str(payload.get("afterId") or "").strip()
    before = dossier.load(target, before_id)
    after = dossier.load(target, after_id)
    if not before or not after:
        return {"ok": False, "error": "One or both dossiers could not be found."}
    return {"ok": True, "diff": dossier.compare(before, after)}


def _action_export(data_dir: Path, payload: dict[str, Any]) -> dict[str, Any]:
    fmt = str(payload.get("format") or "json").lower().strip()
    run_data = payload.get("run")
    if run_data is None:
        target = str(payload.get("target") or "").strip()
        dossier_id = str(payload.get("id") or "").strip()
        if not target or not dossier_id:
            return {"ok": False, "error": "Provide either run data or (target, id)."}
        dossier = _configure_dossier(data_dir)
        run_data = dossier.load(target, dossier_id)
        if run_data is None:
            return {"ok": False, "error": "Dossier not found."}

    if fmt == "json":
        content = json.dumps(run_data, ensure_ascii=False, indent=2, default=str)
        mime = "application/json"
        ext = "json"
    elif fmt == "csv":
        content = _build_csv(run_data)
        mime = "text/csv; charset=utf-8"
        ext = "csv"
    elif fmt == "html":
        content = _build_html(run_data)
        mime = "text/html; charset=utf-8"
        ext = "html"
    else:
        return {"ok": False, "error": f"Unsupported export format: {fmt} (expected json, csv, or html)."}

    safe_target = re.sub(r"[^a-zA-Z0-9._-]+", "_", str(run_data.get("target") or "query"))[:48]
    return {
        "ok": True,
        "format": fmt,
        "mimeType": mime,
        "filename": f"osintgram-{safe_target}.{ext}",
        "content": content,
    }


def _action_run(data_dir: Path, payload: dict[str, Any]) -> int:
    if payload.get("authorizationConfirmed") is not True:
        _emit({"type": "error", "error": "Explicit public-information authorization confirmation is required."})
        return 2

    target = str(payload.get("target") or "").strip().lstrip("@")
    calls = payload.get("calls") or []
    backend = payload.get("backend") or None
    if backend not in (None, "hikerapi", "instagrapi"):
        _emit({"type": "error", "error": f"Invalid backend: {backend}"})
        return 2
    if not isinstance(calls, list) or not calls:
        _emit({"type": "error", "error": "Select at least one Osintgram command to execute."})
        return 2

    max_calls_raw = payload.get("maxCalls")
    max_calls: Optional[int] = None
    if max_calls_raw is not None:
        try:
            max_calls = max(1, min(2000, int(max_calls_raw)))
        except (TypeError, ValueError):
            max_calls = None

    cache_ttl = payload.get("cacheTtlSeconds", DEFAULT_CACHE_TTL_SECONDS)
    try:
        cache_ttl = max(0, int(cache_ttl))
    except (TypeError, ValueError):
        cache_ttl = DEFAULT_CACHE_TTL_SECONDS

    save_dossier = bool(payload.get("saveDossier", True))
    cancel_file = Path(str(payload["cancelFile"])) if payload.get("cancelFile") else None

    token, _ = _resolve_hiker_token(data_dir)
    secrets_to_hide = [token] if token else []

    from src.osint_service import (  # type: ignore
        OsintServiceError,
        PrivateProfileError,
        QueryCancelledError,
        RequestLimitReachedError,
        TargetNotFoundError,
        build_service,
    )
    from src.web.request_cache import PersistentRequestCache  # type: ignore
    from src.web.tools import build_tools, resolve_call_args  # type: ignore

    needs_target = any(
        isinstance(c, dict) and c.get("name") not in TARGET_FREE_COMMANDS for c in calls
    )
    if needs_target and not target:
        _emit({"type": "error", "error": "Enter a public Instagram username for the selected commands."})
        return 2

    cancel_event = threading.Event()
    stop_watcher = threading.Event()

    def _watch_cancel() -> None:
        while not stop_watcher.is_set():
            if cancel_file is not None and cancel_file.exists():
                cancel_event.set()
                return
            time.sleep(0.1)

    watcher = threading.Thread(target=_watch_cancel, daemon=True)
    watcher.start()

    try:
        _emit({"type": "progress", "stage": "init", "message": "Initializing Osintgram Base-mode service..."})
        service = build_service(target if needs_target else None, backend=backend)

        cache_store = PersistentRequestCache(_cache_path(data_dir)) if cache_ttl > 0 else None
        service.api.cache_store = cache_store
        service.api.cache_ttl_seconds = cache_ttl
        service.api.max_calls = max_calls
        service.api.cancelled = cancel_event

        cache_hits = 0

        def _on_call(method_name, total, args, kwargs, status, err_msg):
            nonlocal cache_hits
            if status == "cached":
                cache_hits += 1
            _emit(
                {
                    "type": "api_call",
                    "method": method_name,
                    "callCount": total,
                    "cacheHits": cache_hits,
                    "status": status,
                    "error": _redact_text(err_msg, secrets_to_hide) if err_msg else None,
                }
            )

        service.api.on_call = _on_call

        tools_map = {fn.__name__: fn for fn in build_tools(service)}
        results: list[dict[str, Any]] = []
        active_backend = service.backend_name()

        _emit(
            {
                "type": "started",
                "target": target or None,
                "backend": active_backend,
                "commandCount": len(calls),
            }
        )

        for idx, call in enumerate(calls):
            if cancel_event.is_set():
                raise QueryCancelledError("Search stopped by the user.")

            cmd_name = str((call or {}).get("name") or "").strip()
            cmd_args = (call or {}).get("args") or {}
            fn = tools_map.get(cmd_name)
            if fn is None:
                results.append({"name": cmd_name, "error": f"Unknown command: {cmd_name}", "api_calls": 0, "cache_hits": 0})
                continue

            calls_before = service.api.call_count
            hits_before = cache_hits
            resolved_args = resolve_call_args(fn, cmd_args, max_items=None)

            _emit(
                {
                    "type": "command_start",
                    "index": idx,
                    "total": len(calls),
                    "command": cmd_name,
                    "args": resolved_args,
                }
            )

            try:
                raw_json = fn(**resolved_args)
                parsed = json.loads(raw_json) if isinstance(raw_json, str) else raw_json
                err = parsed.get("error") if isinstance(parsed, dict) else None
                entry = {
                    "name": cmd_name,
                    "args": resolved_args,
                    "result": None if err else parsed,
                    "error": _redact_text(str(err), secrets_to_hide) if err else None,
                    "api_calls": service.api.call_count - calls_before,
                    "cache_hits": cache_hits - hits_before,
                }
            except QueryCancelledError:
                raise
            except (PrivateProfileError, TargetNotFoundError, RequestLimitReachedError, OsintServiceError) as exc:
                entry = {
                    "name": cmd_name,
                    "args": resolved_args,
                    "result": None,
                    "error": _redact_text(str(exc), secrets_to_hide),
                    "api_calls": service.api.call_count - calls_before,
                    "cache_hits": cache_hits - hits_before,
                }
            except Exception as exc:
                entry = {
                    "name": cmd_name,
                    "args": resolved_args,
                    "result": None,
                    "error": _redact_text(str(exc), secrets_to_hide),
                    "api_calls": service.api.call_count - calls_before,
                    "cache_hits": cache_hits - hits_before,
                }

            results.append(entry)
            _emit({"type": "command_done", "index": idx, "total": len(calls), "entry": entry})

        run_record: dict[str, Any] = {
            "target": target or "discovery",
            "mode": "base",
            "backend": active_backend,
            "request": {"calls": calls, "maxCalls": max_calls},
            "results": results,
            "api_calls_total": service.api.call_count,
            "cache_hits_total": cache_hits,
            "saved_at": int(time.time()),
        }

        dossier_summary = None
        if save_dossier:
            dossier = _configure_dossier(data_dir)
            dossier_summary = dossier.save(run_record)
            run_record["id"] = dossier_summary.get("id")

        _emit({"type": "done", "ok": True, "run": run_record, "dossier": dossier_summary})
        return 0
    except QueryCancelledError:
        _emit({"type": "cancelled", "ok": False, "error": "Execution cancelled by user."})
        return 130
    except PrivateProfileError as exc:
        _emit({"type": "error", "error": f"Private profile blocked: {_redact_text(str(exc), secrets_to_hide)}"})
        return 1
    except TargetNotFoundError as exc:
        _emit({"type": "error", "error": _redact_text(str(exc), secrets_to_hide)})
        return 1
    except OsintServiceError as exc:
        _emit({"type": "error", "error": _redact_text(str(exc), secrets_to_hide)})
        return 1
    except Exception as exc:
        _emit({"type": "error", "error": _redact_text(f"Unexpected error: {exc}", secrets_to_hide)})
        return 1
    finally:
        stop_watcher.set()


def main() -> int:
    parser = argparse.ArgumentParser(description="Credentia Local Engine bridge for Datalux/Osintgram")
    parser.add_argument("--repo-dir", required=True)
    parser.add_argument("--data-dir", required=True)
    parser.add_argument("--action", required=True)
    args = parser.parse_args()

    repo_dir = Path(args.repo_dir).resolve()
    data_dir = Path(args.data_dir).resolve()
    if not repo_dir.exists():
        _emit({"ok": False, "error": f"Osintgram repository not found at {repo_dir}."})
        return 1

    raw_stdin = sys.stdin.read().strip()
    payload: dict[str, Any] = {}
    if raw_stdin:
        try:
            payload = json.loads(raw_stdin)
        except json.JSONDecodeError as exc:
            _emit({"ok": False, "error": f"Invalid JSON payload: {exc}"})
            return 2

    _setup_paths(repo_dir, data_dir)

    action = args.action
    if action == "commands":
        _emit(_load_command_specs(repo_dir))
        return 0
    if action == "token_status":
        _emit(_action_token_status(data_dir))
        return 0
    if action == "token_save":
        res = _action_token_save(data_dir, payload)
        _emit(res)
        return 0 if res.get("ok") else 1
    if action == "token_verify":
        res = _action_token_verify(data_dir, payload)
        _emit(res)
        return 0 if res.get("ok") else 1
    if action == "token_delete":
        _emit(_action_token_delete(data_dir))
        return 0
    if action == "estimate":
        res = _action_estimate(payload)
        _emit(res)
        return 0 if res.get("ok") else 1
    if action == "cache_stats":
        _emit(_action_cache_stats(data_dir))
        return 0
    if action == "cache_clear":
        _emit(_action_cache_clear(data_dir))
        return 0
    if action == "dossier_list":
        _emit(_action_dossier_list(data_dir, payload))
        return 0
    if action == "dossier_get":
        res = _action_dossier_get(data_dir, payload)
        _emit(res)
        return 0 if res.get("ok") else 1
    if action == "dossier_delete":
        res = _action_dossier_delete(data_dir, payload)
        _emit(res)
        return 0 if res.get("ok") else 1
    if action == "dossier_diff":
        res = _action_dossier_diff(data_dir, payload)
        _emit(res)
        return 0 if res.get("ok") else 1
    if action == "export":
        res = _action_export(data_dir, payload)
        _emit(res)
        return 0 if res.get("ok") else 1
    if action == "run":
        return _action_run(data_dir, payload)

    _emit({"ok": False, "error": f"Unknown bridge action: {action}"})
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
