"""Check commit messages in a Git revision range."""

from __future__ import annotations

import argparse
import re
import subprocess
import sys

_TITLE_PATTERN = re.compile(r"[a-z][a-z0-9-]*\([a-z0-9][a-z0-9._-]*\): \S(?:.*\S)?")


def validate_commit_title(title: str) -> list[str]:
    """Return validation errors for a conventional commit or PR title."""
    if _TITLE_PATTERN.fullmatch(title) is None:
        return ["title must use '<type>(<scope>): <description>' format"]
    return []


def validate_commit_message(message: str) -> list[str]:
    """Return validation errors for one conventional commit message."""
    if not message.isascii():
        return ["message must use ASCII characters only (English text)"]

    lines = message.splitlines()
    if not lines or not lines[0]:
        return ["message must start with a one-line title"]

    errors: list[str] = []
    errors.extend(validate_commit_title(lines[0]))
    if len(lines) < 3 or lines[1].strip():
        errors.append("title must be followed by a blank line and a body")
    else:
        body_lines = lines[2:]
        if not any(line.strip() for line in body_lines):
            errors.append("body must contain at least one non-empty line")
        elif any(
            previous.strip() and current.strip()
            for previous, current in zip(body_lines, body_lines[1:])
        ):
            errors.append("body paragraphs must be separated by a blank line")
    return errors


def _commit_messages(base: str, head: str) -> list[tuple[str, str]]:
    revision_range = f"{base}..{head}"
    result = subprocess.run(
        ["git", "log", "--no-merges", "--format=%H", revision_range],
        check=True,
        capture_output=True,
        text=True,
    )
    commits = result.stdout.splitlines()
    messages = []
    for commit in commits:
        result = subprocess.run(
            ["git", "show", "-s", "--format=%B", commit],
            check=True,
            capture_output=True,
            text=True,
        )
        messages.append((commit, result.stdout))
    return messages


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Check commit messages introduced between two Git revisions."
    )
    parser.add_argument("base", help="base commit SHA")
    parser.add_argument("head", help="head commit SHA")
    args = parser.parse_args(argv)

    try:
        messages = _commit_messages(args.base, args.head)
    except (OSError, subprocess.CalledProcessError) as error:
        print(f"could not read Git commit messages: {error}", file=sys.stderr)
        return 2

    failures = 0
    for commit, message in messages:
        errors = validate_commit_message(message)
        for error in errors:
            print(f"{commit[:12]}: {error}", file=sys.stderr)
            failures += 1

    if failures:
        print(f"commit message check failed with {failures} error(s)", file=sys.stderr)
        return 1

    print(f"commit message check passed for {len(messages)} commit(s)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
