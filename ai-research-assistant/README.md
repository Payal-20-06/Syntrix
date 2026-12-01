# Syntrix frontend

The frontend is a React and TypeScript application built with Vite. For full-stack setup and deployment instructions, see the [project README](../README.md).

## Local development

```sh
npm install
npm run dev
```

Set `VITE_API_BASE_URL` to the backend origin when developing against a separately running API. Set `VITE_GOOGLE_CLIENT_ID` only when enabling Google sign-in; use the same OAuth client configured on the backend. Do not place API provider secrets in frontend environment variables.

## Checks

```sh
npm test
npm run build
```

Saved research conversations can be exported as Markdown. The PDF option opens the browser print dialog; choose **Save as PDF** to download a PDF copy.
