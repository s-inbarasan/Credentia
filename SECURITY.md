# Security policy

## Scope

This policy covers the Credentia source repository and the deployed application maintained from it.

## Report a vulnerability privately

Do not publish credentials, exploit details involving real users, or sensitive personal data in a public issue. Contact the repository owner through the GitHub profile and include:

- A short description of the affected component.
- Reproduction steps using test data.
- The potential impact.
- Any suggested mitigation.

Allow time for investigation and a fix before public disclosure.

## Safe-use notes

Credentia is an educational project. Its password and phishing analysis utilities use heuristics and must not be treated as professional security assessments. Do not submit real passwords, private documents or production secrets to the public demo.

## Maintainer checklist

- Keep provider credentials server-side.
- Review Supabase Row Level Security and storage policies.
- Avoid exposing service-role keys in browser bundles.
- Rotate credentials immediately if they are committed or disclosed.
- Review dependency and deployment changes before release.
