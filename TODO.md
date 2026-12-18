# Status

Every method in the Python SDK (`primepay-python/src/primepay/client.py`) is now ported to
[src/client.ts](src/client.ts), with tests in `test/client.test.ts`. The lists below record
what exists and where the TypeScript name differs from the Python one.

Conventions the code follows:

- `{v}` means the versioned prefix: `this.get(...)` / `this.post(...)` add `/{apiVersion}/`.
  Only `listOperators` is unversioned.
- Path segments from the caller go through `encodeURIComponent(...)`.
- Required arguments are checked with `requireText(...)` / `requireAmount(...)` before sending.
- Money-moving methods (💸) **require** an `idempotencyKey`. Other POSTs take it as optional
  and fall back to a random UUID.
- Optional body fields are left out when not given (never sent as `null`).
- POST methods take one request object (`createPayment({ amount, currency, ..., idempotencyKey })`).
  When the URL needs an ID, it comes first: `refundPayment(reference, { ... })`.
- Body field names are camelCase, except checkout sessions, which PrimePay wants in
  snake_case. `createCheckoutSession` still takes camelCase and renames the fields.

## Payments

- [x] `getPayment` — `GET {v}/payments/{reference}`
- [x] `getPaymentByOrderId` — `GET {v}/payments/?merchantOrderId={orderId}`
- [x] `createPayment` 💸 — `POST {v}/payments/mobile-money`
- [x] `createSubMerchantPayment` 💸 — `POST {v}/sub-merchants/{subMerchantCode}/payments/mobile-money`

## Refunds

- [x] `getRefunds` (Python: `list_refunds`) — `GET {v}/payments/{reference}/refunds` → `{ refundable, refunds }`
- [x] `getRefund` — `GET {v}/refunds/{reference}`
- [x] `refundPayment` 💸 — `POST {v}/payments/{reference}/refunds`
  With no `amount`, looks up `refundable` first (the one method that may send two requests).

## Payment links

- [x] `getPaymentLink` — `GET {v}/payment-links/{linkId}`
- [x] `createPaymentLink` — `POST {v}/payment-links`
- [x] `createSubMerchantPaymentLink` 💸 — `POST {v}/sub-merchants/{subMerchantCode}/payment-links`
- [x] `deactivatePaymentLink` — `POST {v}/payment-links/{linkId}/deactivate`
- [x] `reactivatePaymentLink` — `POST {v}/payment-links/{linkId}/reactivate`

## Checkout sessions

- [x] `getCheckOutSession` (Python: `get_checkout`) — `GET {v}/checkout/sessions/{sessionId}`
- [x] `createCheckoutSession` 💸 — `POST {v}/checkout/sessions` (snake_case body)
- [x] `cancelCheckoutSession` — `POST {v}/checkout/sessions/{sessionId}/expire`

## Payouts

- [x] `listOperators` — `GET mobile-money/operators?country={country}` (unversioned)
- [x] `getMobileMoneyPhone` (Python: `get_mobile_money`) — `GET {v}/payouts/mobile-money/recipient?provider=&phone=`
- [x] `getBanks` — `GET {v}/payouts/banks` → the list of banks
- [x] `getBank` — `GET {v}/payouts/bank/recipient?bankCode=&accountNumber=`
  Also sends `accountNumber`, which the Python SDK does not.
- [x] `getPayout` — `GET {v}/payouts/{reference}`
- [x] `payMobileMoney` 💸 — `POST {v}/payouts/mobile-money`
- [x] `payBankAccount` 💸 — `POST {v}/payouts/bank`

## Transfers

- [x] `getMerchantAccount` (Python: `get_account`) — `GET {v}/transfers/merchant-account/recipient?accountCode=`
- [x] `getWallet` — `GET {v}/transfers/wallet/recipient?phone=`
- [x] `getTransfer` — `GET {v}/transfers/{reference}`
- [x] `transferToWallet` 💸 — `POST {v}/transfers/wallet`
- [x] `transferToMerchantAccount` 💸 — `POST {v}/transfers/merchant-account`

## Small differences (fixed)

- [x] `getBanks` returns just the list, unpacking `{ banks: [...] }` (what the live API sends),
  and throws `PrimePayError` if the data holds no list, like the Python SDK.
- [x] `getMobileMoneyPhone` trims `phone`, like the Python SDK.
- [x] `getPaymentLink(linkId)` and `getCheckOutSession(sessionId)` use camelCase parameter
  names that match `deactivatePaymentLink` and `cancelCheckoutSession`.

## Later

- [ ] Check each POST method against the live API. `transferToWallet` and
  `transferToMerchantAccount` are confirmed working; the others are tested only with a fake fetch.
- [ ] Replace `PrimePayObject` return types with real interfaces (`Payment`, `Refund`, `Payout`, ...).
- [ ] Turn on `noUnusedLocals` in `tsconfig.json`, so stray editor auto-imports fail the typecheck.
- [x] An npm publish workflow (`.github/workflows/publish.yml`). Still needs the one-time setup
  in the README's "Through GitHub" section before it can publish.
- [ ] When Node 22 reaches end-of-life (April 2027), raise `engines` and the CI matrix to 24+.
