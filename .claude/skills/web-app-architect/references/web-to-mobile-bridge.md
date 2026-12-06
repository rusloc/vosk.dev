# Web-to-Mobile Bridge

When extending the web app engine to serve a mobile app:

## Option A — React Native with Shared API

Keep the engine/API identical. Build the mobile app in React Native, calling the same `/api/v1/` endpoints. Share TypeScript types and validation schemas between web and mobile.

## Option B — Flutter with Shared API

Same API-first approach. Flutter consumes the REST API. Generate Dart types from the OpenAPI spec.

## Option C — Capacitor/Ionic Wrapper

Wrap the existing web app in a native shell using Capacitor. Fastest path to mobile but limited native access. Good for simple apps or internal tools.

## Shared Concerns Across Platforms

- Auth tokens: Use short-lived JWTs with refresh tokens; mobile stores refresh token in secure storage (Keychain/Keystore)
- Push notifications: FCM (Firebase Cloud Messaging) for both iOS and Android; register device tokens via API
- Offline support: Design API responses to be cacheable; use optimistic updates in the client
- Deep linking: Register URL schemes and universal links; handle them in both web and mobile routing
