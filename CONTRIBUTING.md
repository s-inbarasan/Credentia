# Contributing to Credentia

Thanks for taking the time to improve Credentia. The project combines cybersecurity learning content with browser-based utilities, so changes should prioritise clarity, correctness and safe handling of user input.

## Before opening a pull request

- Explain the user problem and the intended behaviour.
- Keep changes focused and avoid unrelated formatting churn.
- Test the affected learning, quiz, account or utility flow.
- Run `npm run lint` and `npm run build` where practical.
- Include screenshots for visible interface changes.
- Update documentation when configuration or behaviour changes.

## Learning content

- Use clear, verifiable explanations.
- Distinguish established security practices from simplified examples.
- Avoid presenting heuristic output as a definitive security verdict.
- Include context and safe next steps for learners.

## Security utilities

- Do not transmit passwords or sensitive inputs to third parties without an explicit, documented reason and user consent.
- Validate imported files and untrusted text.
- Avoid logging secrets, tokens, personal records or raw user submissions.
- Explain limitations and possible false positives.

## Pull requests

Include a concise summary, the affected areas, manual test steps and any relevant screenshots. Do not include production credentials, real user records or private security reports.
