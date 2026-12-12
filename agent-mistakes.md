# Agent Mistakes

This file records deviations that Agents have made during repository tasks and that are supported by evidence.

This file is a non-normative record, not a source of new task rules. Current requirements remain those in `AGENTS.md`, the applicable Skill, and the relevant engineering standards. Unless the Human explicitly adopts a proposed improvement recorded here, it must not change Agent behavior, task scope, or review gates.

## Recording conventions

- Correct a deviation in the current task before recording it. A record does not replace a fix or conceal a failure.
- Record the applicable rule and its source, the actual deviation, the confirmed number of occurrences, verifiable evidence, corrective action, and the Human's decision or pending status.
- Count only confirmed instances. Potential gaps in rule or check coverage must be marked for review and must not be described as violations that have occurred.
- Transfer content into a Skill, `AGENTS.md`, an engineering standard, or a review gate only after the Human explicitly adopts it.

## Records

### L-001: E2E credential was not redacted and appeared in tool output

- **Applicable rule and source:** The E2E testing reference in Work Ability requires that logs and final responses not contain the login password, and that the credential be used only at the SSH password prompt.
- **Actual deviation:** The Agent attempted to redact the E2E reference while reading it, but the regular expression did not match the “password is …” wording, so the line containing the credential appeared in tool output.
- **Occurrences:** One confirmed instance.
- **Evidence and impact:** Tool output in the current task included the credential line; this record does not repeat the credential value.
- **Correction and status:** The Agent informed the Human of the deviation. Subsequent output no longer reads or displays the credential value. Awaiting the Human's decision on whether further action is needed.

### L-002: Local commit message did not follow the required title and body format

- **Applicable rule and source:** The Git commit section of `.agents/skills/work-ability/SKILL.md` requires an English `<type>(<scope>): <description>` title and a non-empty English body describing the behavior change and necessary context.
- **Actual deviation:** The Agent created the local commit with the title `chore: ignore local Codex and legacy project files`, which omitted the required scope, and without a body.
- **Occurrences:** One confirmed commit.
- **Evidence and impact:** The original commit was `d71c66e`. Its title and empty body did not meet the repository's stated commit-message format, which the Skill says is checked by PR CI.
- **Correction and status:** At the Human's direction, the Agent amended only the local commit message to `chore(repo): ignore local Codex and legacy project files` and added an English body; the committed file content was unchanged. The Human approved the exact amended message. The corrected commit remains local.
