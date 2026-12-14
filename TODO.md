# Methods still to port

`listOperators` and `getPayment` in [src/client.ts](src/client.ts) are the worked examples.
Port the rest one at a time from the C# SDK (or the Python SDK in
`primepay-python/src/primepay/client.py`), adding tests for each in `test/client.test.ts`.

Conventions:

- `{v}` means the versioned prefix: call `this.get(...)` / `this.post(...)` and the client adds
  `/{apiVersion}/` for you. Only `listOperators` is unversioned.
- Wrap every path segment that comes from the caller in `encodeURIComponent(...)`.
- Check required arguments with `requireText(...)` before sending.
- Money-moving methods (marked 💸) **require** an `idempotencyKey` argument and throw a
  `TypeError` if it is missing. Other POSTs take it as optional and fall back to a random UUID.
- Leave optional body fields out when the caller did not give them (don't send `null`).
- Body field names are **camelCase**, except checkout sessions, which use **snake_case**.
- A suggested TypeScript shape: required values as normal parameters, optional ones in a final
  options object, e.g. `createPayment({ amount, currency, ... , idempotencyKey })`. Pick one style
  and use it everywhere.

## Payments

- [ ] `createPayment` 💸 — `POST {v}/payments/mobile-money`
  Body: `amount`, `currency`, `customerPhone`, `provider`, `merchantOrderId`;
  optional `description`, `email`, `firstName`, `lastName`, `callbackUrl`, `metadata` (string map).
- [ ] `createSubMerchantPayment` 💸 — `POST {v}/sub-merchants/{subMerchantCode}/payments/mobile-money`
  Same body as `createPayment`. Require `subMerchantCode`.
- [ ] `getPaymentByOrderId` — `GET {v}/payments/?merchantOrderId={orderId}` (note the trailing `/`, as in the Python SDK)

## Refunds

- [ ] `listRefunds` — `GET {v}/payments/{reference}/refunds` → `{ refundable, refunds }`
- [ ] `getRefund` — `GET {v}/refunds/{reference}`
- [ ] `refundPayment` 💸 — `POST {v}/payments/{reference}/refunds`
  Body: `amount`; optional `reason`.
  If `amount` is not given (full refund), first call `listRefunds(reference)` and use its
  `refundable`; if that is `<= 0`, throw an `Error` saying there is nothing left to refund.
  This is the one method that may send two requests.

## Payment links

- [ ] `createPaymentLink` — `POST {v}/payment-links`
  Body: `name`, `amount`, `collectEmail` (default `false`); optional `description`.
- [ ] `createSubMerchantPaymentLink` 💸 — `POST {v}/sub-merchants/{subMerchantCode}/payment-links`
  Body: `name`, `amount`, `collectEmail`; optional `description`, `usage` (`"once" | "many"`),
  `expiresIn`, `items` (each `{ name, unitAmount, quantity, description? }`).
  Requires `subMerchantCode` and `idempotencyKey`.
- [ ] `getPaymentLink` — `GET {v}/payment-links/{reference}`
- [ ] `deactivatePaymentLink` — `POST {v}/payment-links/{linkId}/deactivate` (no body)
- [ ] `reactivatePaymentLink` — `POST {v}/payment-links/{linkId}/reactivate` (no body)

## Checkout sessions (snake_case body)

- [ ] `createCheckoutSession` 💸 — `POST {v}/checkout/sessions`
  Body: `amount`, `currency`, `reference`, `description`, `return_url`, `cancel_url`;
  optional `customer` (`{ first_name?, last_name?, email?, phone? }`),
  `line_items` (each `{ name, description?, quantity, unit_amount }`), `metadata` (string map),
  `sub_merchant_account_code`.
- [ ] `getCheckout` — `GET {v}/checkout/sessions/{sessionId}`
- [ ] `cancelCheckoutSession` — `POST {v}/checkout/sessions/{sessionId}/expire` (no body)

## Payouts

- [ ] `payMobileMoney` 💸 — `POST {v}/payouts/mobile-money`
  Body: `amount`, `currency`, `provider`, `phone`, `reference`; optional `recipientName`, `description`.
- [ ] `payBankAccount` 💸 — `POST {v}/payouts/bank`
  Body: `amount`, `currency`, `bankCode`, `accountNumber`, `accountName`, `reference`;
  optional `recipientName`, `description`.
- [ ] `getPayout` — `GET {v}/payouts/{reference}`
- [ ] `getMobileMoney` — `GET {v}/payouts/mobile-money/recipient?provider={provider}&phone={phone}` (trim `phone`)
- [ ] `getBank` — `GET {v}/payouts/bank/recipient?bankCode={bankCode}`
- [ ] `getBanks` — `GET {v}/payouts/banks`
  The data may be a list or `{ banks: [...] }`; return the list, and throw `PrimePayError`
  if it is neither.

## Transfers

- [ ] `transferToWallet` 💸 — `POST {v}/transfers/wallet`
  Body: `amount`, `currency`, `phone`; optional `description`.
- [ ] `transferToMerchantAccount` 💸 — `POST {v}/transfers/merchant-account`
  Body: `amount`, `currency`, `accountCode`, `recipientType` (`"own_account" | "other_account"`);
  optional `description`.
- [ ] `getTransfer` — `GET {v}/transfers/{reference}`
- [ ] `getWallet` — `GET {v}/transfers/wallet/recipient?phone={phone}`
- [ ] `getAccount` — `GET {v}/transfers/merchant-account/recipient?accountCode={accountCode}`

## Later

- [ ] Replace `PrimePayObject` return types with real interfaces (`Payment`, `Refund`, `Payout`, ...).
- [ ] An npm publish workflow (`.github/workflows/publish.yml`) once the package name and owner are settled.
- [ ] Revisit the Node matrix: Node 18 and 20 are end-of-life. Dropping them lets you upgrade
  to vitest 5 / tsup 9, which need Node 22+.
