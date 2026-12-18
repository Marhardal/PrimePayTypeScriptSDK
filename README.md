# PrimePay TypeScript SDK

Server-side TypeScript/JavaScript client for the PrimePay payments API: mobile money (Airtel, TNM),
payment links, checkout, payouts, transfers and refunds.

> **Status: 0.x.** Every endpoint of the PrimePay API is covered. Results are typed loosely
> (`PrimePayObject`) for now, and the API may change before 1.0.

> **Server-side only.** The client needs your PrimePay **secret key**. Never use it in browser,
> React Native or other client-side code, where anyone could read the key.

## Using the SDK

Requires Node.js 22 or later (it uses Node's built-in `fetch`; there are no runtime dependencies).

```bash
npm install primepay
```

```ts
import { Client, PrimePayError } from "primepay";
// CommonJS works too: const { Client, PrimePayError } = require("primepay");

const client = new Client({
  baseUrl: process.env.PRIMEPAY_BASE_URL!,   // without "/v1"
  secretKey: process.env.PRIMEPAY_SECRET_KEY!,
  // apiVersion: "v1",   // default
  // timeoutMs: 30_000,  // default
});

const operators = await client.listOperators("MW");

try {
  const payment = await client.getPayment("TXN-123");
  console.log(payment.status);
} catch (err) {
  if (err instanceof PrimePayError) {
    // Quote err.requestId to PrimePay support.
    console.error(err.message, err.code, err.statusCode, err.requestId);
  } else {
    throw err;
  }
}
```

Every method returns the `data` part of PrimePay's JSON response.

| Problem | What is thrown |
| --- | --- |
| Missing or invalid argument (checked before sending) | `TypeError` |
| PrimePay returns an error, or a response that is not JSON | `PrimePayError` (`message`, `code`, `statusCode`, `requestId`, `body`) |
| Network failure or timeout | fetch's own error (a timeout has `name === "TimeoutError"`) |

### Methods

| Area | Look up | Create / act |
| --- | --- | --- |
| Payments | `getPayment`, `getPaymentByOrderId` | `createPayment` 💸, `createSubMerchantPayment` 💸 |
| Refunds | `getRefunds`, `getRefund` | `refundPayment` 💸 |
| Payment links | `getPaymentLink` | `createPaymentLink`, `createSubMerchantPaymentLink` 💸, `deactivatePaymentLink`, `reactivatePaymentLink` |
| Checkout | `getCheckOutSession` | `createCheckoutSession` 💸, `cancelCheckoutSession` |
| Payouts | `listOperators`, `getMobileMoneyPhone`, `getBanks`, `getBank`, `getPayout` | `payMobileMoney` 💸, `payBankAccount` 💸 |
| Transfers | `getWallet`, `getMerchantAccount`, `getTransfer` | `transferToWallet` 💸, `transferToMerchantAccount` 💸 |

Each method has doc comments, so your editor shows its parameters and what it returns.

### Idempotency keys (💸 methods)

Methods marked 💸 move money and **require** an `idempotencyKey`: a value that names one
operation, such as your own order or payout ID. Reuse the same key when you retry after a
timeout or network error, and PrimePay carries out the request only once. A new key means a
new payment.

```ts
const payment = await client.createPayment({
  amount: 5000,
  currency: "MWK",
  customerPhone: "+265...",
  provider: "airtel",
  merchantOrderId: "ORDER-1001",
  idempotencyKey: "ORDER-1001",
});
```

The other POST methods accept an optional `idempotencyKey` and use a random one if you leave it out.

## Working on the SDK

### First-time setup

Install a current LTS of [Node.js](https://nodejs.org/) (22 or later; 24 recommended), then in this folder:

```powershell
npm install
```

This reads `package.json` (think `.csproj` + `PackageReference`s) and downloads the dev tools
into `node_modules/` (think the NuGet packages folder). `package-lock.json` pins exact versions,
like a NuGet lock file; commit it. CI uses `npm ci`, which installs exactly what the lock file says.

### Everyday commands

| Command | What it does | C# equivalent |
| --- | --- | --- |
| `npm run typecheck` | Type-checks everything with `tsc`, writes nothing | `dotnet build` (just the errors) |
| `npm test` | Runs the tests once with vitest | `dotnet test` |
| `npm run test:watch` | Re-runs tests every time you save | `dotnet watch test` |
| `npm run build` | Builds `dist/` with tsup (ESM + CommonJS + `.d.ts` types) | `dotnet pack` (minus the package) |
| `npm run example` | Runs `examples/quickstart.ts` against the real API | `dotnet run` |

### Running the example

The example calls the real PrimePay API, so it needs your API host and a test secret key.
The easiest way is a `.env` file (git-ignored, so the key is never committed):

```powershell
Copy-Item .env.example .env
notepad .env    # replace both placeholder values
npm run example
npm run example -- TXN-some-reference   # also looks up a payment
```

Or set them in the shell instead (these win over `.env`):

```powershell
$env:PRIMEPAY_BASE_URL = "https://your-primepay-api-host"
$env:PRIMEPAY_SECRET_KEY = "sk_test_..."
```

To check the SDK without the real API, run `npm test`: the tests use a fake `fetch`.

### Project layout

```
src/
  index.ts        public exports (what users can import)
  client.ts       the Client class  <- start here when porting methods
  errors.ts       PrimePayError and response/error parsing
test/
  client.test.ts  tests, using a fake fetch (no network)
examples/
  quickstart.ts   runnable example
TODO.md           every method with its HTTP path, plus open follow-ups
```

### Adding a method

1. Copy a similar method in [src/client.ts](src/client.ts): `getPayment` for a GET, or
   `payMobileMoney` for a POST with a request object.
2. Export any new request type from [src/index.ts](src/index.ts).
3. Add tests in [test/client.test.ts](test/client.test.ts): check the URL, method, headers and
   body the fake fetch received, plus the argument checks.
4. `npm run typecheck` and `npm test`, then add it to TODO.md and the methods table above.

### Notes for C# developers

- `Promise<T>` is `Task<T>`; `async`/`await` work the same way.
- `string | undefined` is like `string?` with nullable reference types on. `strict` mode is on,
  so the compiler makes you handle `undefined`.
- `interface` describes the shape of a plain object; there are no runtime types. Generics such as
  `get<T>()` are erased when compiled, so `T` is not checked against the JSON at runtime.
- `private` is compile-time only; `#name` fields are private at runtime too (used for the secret key).
- `instanceof` in a `catch` is how you tell error types apart; there are no typed `catch` clauses.
- ES modules: `import`/`export` per file, roughly like `using` + `public`. Imports end in `.js`
  even in `.ts` files, because they name the file that exists after compilation.
- The toolchain: `tsc` checks types, `tsup` bundles for publishing, `tsx` runs `.ts` files directly,
  `vitest` runs tests.

## Releasing

### By hand

1. Make sure the working tree is committed and `npm test` passes.
2. Bump the version: `npm version patch` (0.1.0 → 0.1.1), `minor` (→ 0.2.0) or `major`.
   This edits `package.json`, commits, and tags the commit (`v0.1.1`), like bumping `<Version>`
   in a `.csproj`.
3. Preview what will be uploaded: `npm pack --dry-run` (only `dist/`, `README.md`, `LICENSE`
   and `package.json` should be listed).
4. Publish: `npm publish`. The `prepublishOnly` script runs the typecheck, the tests and a
   fresh build first, and stops the publish if any of them fail.

You need an npm account with two-factor authentication (npm refuses to publish without it), and
`npm login` once per machine. A published version can never be overwritten, so always bump
before publishing again.

### Through GitHub

[.github/workflows/publish.yml](.github/workflows/publish.yml) publishes to npm whenever a
GitHub Release is published, using npm's trusted publishing (no npm token stored in GitHub).
One-time setup:

1. Push the code to GitHub and add a matching `repository` field to `package.json`.
2. Publish the first version by hand (above), so the package exists on npm.
3. On npmjs.com, open the package → **Settings** → **Trusted publishing**, choose GitHub
   Actions, and enter the repository and the workflow file name `publish.yml`.

Then each release is: `npm version patch`, `git push --follow-tags`, and publish a GitHub
Release for the new tag. The workflow refuses to publish if the tag does not match the
version in `package.json`.

### Package name

The name `primepay` was free on npm when this project was created; if it is taken (or npm rejects
it as too similar to another name), use a scope such as `@prosystemstech/primepay` and publish
the first time with `npm publish --access public`.

## License

MIT. See [LICENSE](LICENSE).
