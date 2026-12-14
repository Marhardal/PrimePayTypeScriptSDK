// Quickstart: list Malawi's mobile money operators, then look up one payment.
//
// Run it (PowerShell):
//   $env:PRIMEPAY_BASE_URL = "https://..."; $env:PRIMEPAY_SECRET_KEY = "sk_test_..."
//   npm run example                       # lists operators
//   npm run example -- TXN-your-reference # also looks up that payment
//
// `npm run example` uses tsx, which runs a .ts file directly without a build step
// (a bit like `dotnet run` for a single file). It imports from ../src, so you see your edits
// immediately. Real users would write `import { Client } from "primepay"` instead.

import { Client, PrimePayError } from "../src/index.js";

// process.env is Environment.GetEnvironmentVariable. Values are `string | undefined`.
const baseUrl = process.env.PRIMEPAY_BASE_URL;
const secretKey = process.env.PRIMEPAY_SECRET_KEY;

if (!baseUrl || !secretKey) {
  console.error("Set PRIMEPAY_BASE_URL and PRIMEPAY_SECRET_KEY first (see README.md).");
  process.exit(1);
}

const client = new Client({ baseUrl, secretKey });

// An ES module can `await` at the top level, so there is no need for an async Main().
try {
  const operators = await client.listOperators("MW");
  console.log("Operators in Malawi:");
  console.table(operators);

  // process.argv is like `string[] args`, but starts with the node and script paths.
  const reference = process.argv[2];
  if (reference) {
    const payment = await client.getPayment(reference);
    console.log(`Payment ${reference}:`, payment);
  }
} catch (err) {
  if (err instanceof PrimePayError) {
    console.error(`PrimePay error: ${err.message}`, {
      code: err.code,
      statusCode: err.statusCode,
      requestId: err.requestId,
    });
    process.exit(1);
  }
  throw err;
}
