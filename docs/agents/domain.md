# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

**Layout: single-context.** This repo is one bounded context — the Super Admin,
Department Admin and Sales Executive modules are role-based access layers over a
single shared domain (`Department`, `User`, `Quotation`, `Customer`, `Product`),
not separate contexts. So one `GLOSSARY.md` and one `docs/adr/`, both at the root.

These sit **alongside** the repo's existing `.ai/rules/` convention, which holds
path-scoped coding rules (see `.ai/rules/index.md`) and is indexed with
`php artisan boost:index-rules`. Domain docs describe the domain; `.ai/rules/`
constrains how code is written. Neither replaces the other.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root, or
- **`GLOSSARY-MAP.md`** at the repo root if it exists: it points at one `GLOSSARY.md` per context. Read each one relevant to the topic.
- **`docs/adr/`**: read ADRs that touch the area you're about to work in. In multi-context repos, also check `src/<context>/docs/adr/` for context-scoped decisions.

If any of these files don't exist, **proceed silently**. Don't flag their absence; don't suggest creating them upfront. The `/domain-modeling` skill (reached via `/grill-with-docs` and `/improve-codebase-architecture`) creates them lazily when terms or decisions actually get resolved.

## File structure

This repo (single-context). Both domain-doc paths are created lazily, only when a
term or decision is actually resolved:

```
/
├── GLOSSARY.md            ← created lazily by /domain-modeling
├── docs/
│   ├── adr/               ← created lazily; one file per decision
│   └── agents/            ← this config
├── .ai/rules/             ← existing, separate: path-scoped coding rules
├── app/                   ← Laravel backend (Models, Actions, Http)
├── resources/js/          ← Inertia + React frontend
├── routes/
└── tests/
```

ADR filenames follow `NNNN-kebab-title.md`, e.g. `docs/adr/0001-department-scoping.md`.

If this repo ever splits into several bounded contexts, the convention is a root
`GLOSSARY-MAP.md` pointing at one `GLOSSARY.md` per context, with context-scoped
`docs/adr/` directories beside them.

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in `GLOSSARY.md`. Don't drift to synonyms the glossary explicitly avoids.

If the concept you need isn't in the glossary yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-0007 (event-sourced orders), but worth reopening because…_
