#!/usr/bin/env python3
"""Validate a plan.md for Engineering OS size and structure limits.

Usage:
    check-plan.py [PLAN_PATH]

Defaults to ./plan.md when no path is given.

Hard caps (failure, exit 1):
    - Max 120 lines (counted via str.splitlines()).
    - Max 6144 bytes (6 KB) UTF-8 file size.

Soft warning (exit 0):
    - Line count > 100 and <= 120.

Required H2 sections (exact, case-sensitive), in this exact order, each once:
    ## Goal
    ## Current State
    ## Next Steps
    ## Last Updated

No missing, duplicate, out-of-order, or extra H2 headings are allowed. Each
required section must have a non-empty body (not just whitespace). HTML
comments (<!-- ... -->) are stripped before headings and bodies are parsed.

Exit codes:
    0 - valid (no hard violations; a soft warning may still be printed).
    1 - one or more hard violations, or the file cannot be read/decoded.
"""

import re
import sys
from collections import Counter

LINE_LIMIT = 120
LINE_SOFT_WARN = 100
BYTE_LIMIT = 6144  # 6 KB

REQUIRED_HEADINGS = [
    "## Goal",
    "## Current State",
    "## Next Steps",
    "## Last Updated",
]

# Matches HTML comments, including comments spanning multiple lines.
_HTML_COMMENT_RE = re.compile(r"<!--.*?-->", re.DOTALL)

# A top-level H2 heading line: starts at column 0 with "## " and has content.
_H2_RE = re.compile(r"^## .+")

# Any Markdown ATX heading (H1-H6) starts a new section boundary.
_HEADING_RE = re.compile(r"^#")


def _collect_h2_headings(text):
    """Return all top-level H2 heading lines, in document order."""
    headings = []
    for line in text.splitlines():
        stripped = line.rstrip()
        if _H2_RE.match(stripped):
            headings.append(stripped)
    return headings


def _h2_sequence_errors(headings):
    """Return diagnostics when the H2 sequence is not exactly as required."""
    if headings == REQUIRED_HEADINGS:
        return []

    errors = [
        "H2 section sequence mismatch: "
        f"found [{', '.join(headings)}], "
        f"expected [{', '.join(REQUIRED_HEADINGS)}]"
    ]

    missing = [h for h in REQUIRED_HEADINGS if h not in headings]
    if missing:
        errors.append("missing required section(s): " + ", ".join(missing))

    counts = Counter(headings)
    duplicates = sorted({h for h, c in counts.items() if c > 1})
    if duplicates:
        errors.append("duplicate section heading(s): " + ", ".join(duplicates))

    unexpected = list(dict.fromkeys(h for h in headings if h not in REQUIRED_HEADINGS))
    if unexpected:
        errors.append("unexpected H2 heading(s): " + ", ".join(unexpected))

    if sorted(headings) == sorted(REQUIRED_HEADINGS) and headings != REQUIRED_HEADINGS:
        errors.append("required sections are out of order")

    return errors


def _section_bodies(lines):
    """Map each required heading to its body lines.

    A section body ends at the next heading line of any level. Only the exact
    required H2 headings open a tracked section.
    """
    bodies = {h: [] for h in REQUIRED_HEADINGS}
    current = None
    for line in lines:
        stripped = line.rstrip()
        if stripped in REQUIRED_HEADINGS:
            current = stripped
            continue
        if _HEADING_RE.match(stripped):
            current = None
            continue
        if current is not None:
            bodies[current].append(line)
    return bodies


def _body_is_empty(body_lines):
    return not "".join(body_lines).strip()


def main(argv):
    if len(argv) > 2:
        print("usage: check-plan.py [PLAN_PATH]", file=sys.stderr)
        return 1

    path = argv[1] if len(argv) == 2 else "./plan.md"

    try:
        with open(path, "rb") as fh:
            raw = fh.read()
    except OSError as exc:
        print(f"error: cannot read plan: {path} ({exc})", file=sys.stderr)
        return 1

    byte_size = len(raw)
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        print(f"error: plan is not valid UTF-8: {path} ({exc})", file=sys.stderr)
        return 1

    # Size limits are measured against the original raw file.
    line_count = len(text.splitlines())

    # Strip HTML comments BEFORE parsing headings and section bodies.
    stripped_text = _HTML_COMMENT_RE.sub("", text)

    h2_headings = _collect_h2_headings(stripped_text)

    hard_errors = []
    if line_count > LINE_LIMIT:
        hard_errors.append(f"line count {line_count} exceeds limit {LINE_LIMIT}")
    if byte_size > BYTE_LIMIT:
        hard_errors.append(
            f"byte size {byte_size} exceeds limit {BYTE_LIMIT} "
            f"({BYTE_LIMIT // 1024} KB)"
        )

    hard_errors.extend(_h2_sequence_errors(h2_headings))

    # Only check bodies when the heading sequence is exactly right; otherwise
    # the body diagnostics would be misleading.
    if h2_headings == REQUIRED_HEADINGS:
        bodies = _section_bodies(stripped_text.splitlines())
        empty = [h for h in REQUIRED_HEADINGS if _body_is_empty(bodies[h])]
        if empty:
            hard_errors.append("empty required section(s): " + ", ".join(empty))

    if hard_errors:
        print(f"error: {path} failed validation:", file=sys.stderr)
        print(f"  line count: {line_count} (limit {LINE_LIMIT})", file=sys.stderr)
        print(f"  byte size:  {byte_size} (limit {BYTE_LIMIT})", file=sys.stderr)
        for message in hard_errors:
            print(f"  - {message}", file=sys.stderr)
        return 1

    print(f"OK: {path} ({line_count} lines, {byte_size} bytes)")
    if line_count > LINE_SOFT_WARN:
        print(
            f"warning: {path} is {line_count} lines "
            f"(soft limit {LINE_SOFT_WARN}; hard limit {LINE_LIMIT})"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
