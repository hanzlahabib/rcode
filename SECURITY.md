# Security Policy

## Supported Versions

| Version | Status |
|---------|--------|
| 5.x     | Active: bug fixes and security patches |
| < 5     | End-of-life. Upgrade with `npx nizamify install`. |

## Reporting a Vulnerability

Please **do not** open public GitHub issues for security vulnerabilities.

Email reports to **hanzla.dev@gmail.com** with:

- A clear description of the issue and the affected component
- Steps to reproduce or a proof-of-concept
- The rcode version (`rcode version`)
- Any suggested remediation if you have one

You will receive an acknowledgement within 72 hours. I aim to ship a fix or mitigation within 14 days for high-severity issues, and within 30 days for medium-severity issues. The 90-day public disclosure window starts from the date of your initial report.

## Scope

The following components are in scope:

- The `nizamify` CLI (`cli/`)
- The shipped skills and agents (`rcode/`)

The following are explicitly out of scope:

- Third-party LLM APIs (Anthropic, OpenAI, Google, etc.)
- IDE extensions that rcode plugs into (Claude Code, Codex)
- Content you write yourself, such as plans in `.planning/`
- Issues that require local filesystem write access to a user's project (the threat model assumes the user trusts their own working tree)

## Acknowledgements

This section will be updated as reports are received and fixes ship.

_None yet._

## Disclosure Policy

Once a fix is shipped:

1. A CVE will be requested if appropriate (rcode is a tool, not a service, so most issues will be CWE-tracked rather than CVE-tracked).
2. The fix commit will reference the report in `CHANGELOG.md` under a `Security` heading for the affected version.
3. The reporter will be credited in the Acknowledgements above unless they prefer to remain anonymous.

Reports made in good faith will be welcomed, even if the issue turns out to be out of scope or a known limitation.
