# Contributing

Daab is a solo project and its code is not open source (see [LICENSE](LICENSE)).

- Bug reports and suggestions are welcome as issues. Never include personal data, client messages or keys.
- Security problems go through [SECURITY.md](SECURITY.md), not issues.
- Pull requests are accepted only after they have been agreed with the owner in an issue. By sending one, you give the owner the right to use, change and license your contribution.

Before sending an agreed change, run from the repository root:

```bash
npm install --legacy-peer-deps
npm run lint
npm test
npm run check:colors -w @daab/web
```
