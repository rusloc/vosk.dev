# User Flow Architecture

For any user flow (onboarding, checkout, settings, admin panels, dashboards), use this framework:

## Flow Design Template

1. **Entry point** — How does the user arrive? (direct link, redirect after auth, in-app navigation)
2. **Steps** — What discrete steps exist? Map each as a state.
3. **State management** — Where is progress stored? (URL params for shareable state, server session for sensitive flows, local state for ephemeral wizards)
4. **Validation gates** — What must be true before proceeding? (auth check, email verified, payment method added, required fields)
5. **Error paths** — What happens on failure at each step? (retry, redirect, show inline error, escalate to support)
6. **Completion** — What happens when the flow ends? (redirect, confirmation page, trigger downstream events)

## Complex Flow Patterns

- **Multi-step wizards**: Use URL-based step tracking (`/onboarding/step-2`) so users can bookmark/share progress. Store draft data server-side with an expiry.
- **Role-based dashboards**: Route to different layouts based on user role at the layout level, not the page level. Share components across roles where possible.
- **Settings pages**: Group by domain (Profile, Security, Billing, Integrations, Notifications). Each group is a tab or nested route. Save per-section, not per-page.
- **Admin panels**: Separate admin routes entirely (`/admin/`). Use middleware-level role checks. Provide audit logging for all admin mutations.
