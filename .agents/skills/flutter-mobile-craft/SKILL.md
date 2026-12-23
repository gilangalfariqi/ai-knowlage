---
name: flutter-mobile-craft
description: Production Flutter and Dart engineering patterns for responsive layouts, smooth scrolling, safe async state, strict form validation, and resilient REST API integration.
---

# Flutter Mobile Craft

## When to Use
- When building or refactoring Flutter screens, forms, dropdown sheets, dashboards, or Riverpod/BLoC controllers.

## Core Checklist
1. **Zero-Jank & Safe Layouts**:
   - Guard dialogs and sheets with `Flexible` + `ConstrainedBox(maxHeight: mediaHeight * 0.85)` to prevent `BOTTOM OVERFLOWED` errors.
   - Avoid nested `BackdropFilter` inside scrollable lists; prefer lightweight simulated surfaces for list cards.
   - Always check `mounted` before calling `setState`, `Navigator.pop`, or `ScaffoldMessenger` after `await`.
2. **Lifecycle & Focus Safety**:
   - Unfocus active inputs (`FocusScope.of(context).unfocus()`) before opening/closing modal sheets and before form submission to avoid `_dependents.isEmpty` assertion errors.
   - Own `TextEditingController` inside a dedicated `StatefulWidget` when used inside a modal sheet, or dispose after route transition settles.
3. **API Contract Hygiene**:
   - Never render raw nested JSON maps in UI text; normalize with a dedicated parser/formatter.
   - Align client-side input formatters and validators (phone length, numeric bounds, password length) strictly with backend rules.
4. **Verification**:
   - Run `dart analyze` (0 errors, 0 warnings) and targeted `flutter test` suites before finishing.
