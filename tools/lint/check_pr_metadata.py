"""Check a pull request title and description against repository conventions."""

from __future__ import annotations

import os
import re
import sys

from tools.lint.check_commit_messages import validate_commit_title

_REQUIRED_SECTIONS = ("## Summary", "## Changes", "## Integration Scope")
_SECOND_LEVEL_HEADING = re.compile(r"^##\s")


def validate_pr_title(title: str) -> list[str]:
    """Return validation errors for a PR title."""
    errors: list[str] = []
    if not title.isascii():
        errors.append("title must use ASCII characters only (English text)")
    errors.extend(validate_commit_title(title))
    return errors


def validate_pr_body(body: str) -> list[str]:
    """Return validation errors for a PR description."""
    errors: list[str] = []
    if not body.isascii():
        errors.append("body must use ASCII characters only (English text)")

    lines = body.splitlines()
    headings = [
        (index, line)
        for index, line in enumerate(lines)
        if _SECOND_LEVEL_HEADING.match(line)
    ]
    if [line for _, line in headings] != list(_REQUIRED_SECTIONS):
        expected = ", ".join(_REQUIRED_SECTIONS)
        errors.append(f"body must contain exactly these sections in order: {expected}")
        return errors

    first_heading_index = headings[0][0]
    if any(line.strip() for line in lines[:first_heading_index]):
        errors.append("body must not contain text before the Summary section")

    for index, (heading_index, heading) in enumerate(headings):
        next_heading_index = (
            headings[index + 1][0] if index + 1 < len(headings) else len(lines)
        )
        section_lines = lines[heading_index + 1 : next_heading_index]
        if not any(line.strip() for line in section_lines):
            errors.append(f"{heading} section must not be empty")
        if heading == "## Changes" and not any(
            line.startswith("- ") and line[2:].strip() for line in section_lines
        ):
            errors.append(
                "Changes section must contain at least one non-empty '- ' bullet"
            )

    return errors


def validate_pr_metadata(title: str, body: str) -> list[str]:
    """Return all validation errors for a PR title and description."""
    return [*validate_pr_title(title), *validate_pr_body(body)]


def main() -> int:
    title = os.environ.get("PR_TITLE", "")
    body = os.environ.get("PR_BODY", "")
    errors = validate_pr_metadata(title, body)
    if errors:
        for error in errors:
            print(error, file=sys.stderr)
        print(f"PR metadata check failed with {len(errors)} error(s)", file=sys.stderr)
        return 1

    print("PR metadata check passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
