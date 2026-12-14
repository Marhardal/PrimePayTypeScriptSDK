# PrimePay TypeScript SDK

Server-side TypeScript/JavaScript client for the PrimePay payments API: mobile money (Airtel, TNM),
payment links, checkout, payouts, transfers and refunds.

> **Status: early starter.** Only `listOperators` and `getPayment` are implemented so far.
> See [TODO.md](TODO.md) for the methods still to port.

> **Server-side only.** The client needs your PrimePay **secret key**. Never use it in browser,
> React Native or other client-side code, where anyone could read the key.

## Using the SDK

Requires Node.js 18 or later (it uses Node's built-in `fetch`; there are no runtime dependencies).

```bash
npm install primepay   # not published yet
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

Money-moving methods will require an idempotency key: a value that stays the same when you
retry the same request, such as your own order ID. PrimePay carries out a request only once per key.

## Working on the SDK

### First-time setup

Install a current LTS of [Node.js](https://nodejs.org/) (22 or 24; anything from 18 works), then in this folder:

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

The `.env` file is loaded by Node 20.12 or later. On Node 18, use the shell variables.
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
TODO.md           methods still to port, with their HTTP paths and body fields
```

### Porting a method

1. Pick a method from [TODO.md](TODO.md).
2. Copy `getPayment` (for a GET) in [src/client.ts](src/client.ts) and change the path, or call
   `this.post(path, body, idempotencyKey)` for a POST.
3. Add tests in [test/client.test.ts](test/client.test.ts): check the URL, method, headers and
   body the fake fetch received, plus the argument checks.
4. `npm run typecheck` and `npm test`, then tick it off in TODO.md.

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

## Releasing (later)

Not set up yet. Planned: a GitHub Actions workflow that runs `npm publish` on a version tag.
The name `primepay` was free on npm when this project was created; if it is taken (or npm rejects
it as too similar to another name), use a scope such as `@prosystemstech/primepay`.

## License

MIT. See [LICENSE](LICENSE).
