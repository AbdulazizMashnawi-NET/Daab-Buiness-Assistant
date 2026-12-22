# Security policy

## Reporting a vulnerability

Please do not open a public issue, pull request or discussion about a security problem.

- Use **Security → Report a vulnerability** on this repository, if the button is there.
- Otherwise, contact the owner privately through their GitHub profile and ask for a private channel before sending details.

Include what is affected, the steps to reproduce it and the impact you expect. Do not access other people's data, disrupt the service or send messages to real people while testing.

## Supported versions

Only the latest commit on `main` receives fixes.

## Secrets

Keys live in `apps/web/.env`, which is not committed; `apps/web/.env.example` lists the names only. If you find a real key in the code or its history, report it as above.
